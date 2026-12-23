package com.sorark.pms.leave;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.dept.DeptService;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeChanged;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.employee.EmployeeType;
import com.sorark.pms.leave.LeaveDtos.LeaveBalance;
import com.sorark.pms.leave.LeaveDtos.LeaveDetail;
import com.sorark.pms.leave.LeaveDtos.LeaveGrantRequest;
import com.sorark.pms.leave.LeaveDtos.LeaveGrantResponse;
import com.sorark.pms.leave.LeaveDtos.LeaveQuery;
import com.sorark.pms.leave.LeaveDtos.LeaveRow;
import com.sorark.pms.leave.LeaveDtos.LeaveUsage;
import com.sorark.pms.leave.LeaveRules.Use;
import com.sorark.pms.worktime.WorkCategory;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.RakuSystemProperties;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 年休（年次有給休暇）。正社員・契約社員に入社日から労基法の日数を自動付与し（定時任务 leave.grant）、人事（leave:edit）が手動で追加・調整する。
 * 取得は作業表の年休・半休で、承認済みのものを残日数から引く（古い付与から充当、付与日から 2 年で失効）。
 */
@Service
@Transactional(readOnly = true)
public class LeaveService {

    private static final Set<EmployeeType> ELIGIBLE = Set.of(EmployeeType.REGULAR, EmployeeType.CONTRACT);
    private static final BigDecimal HALF = new BigDecimal("0.5");

    private final LeaveGrantRepository repository;
    private final EmployeeRepository employees;
    private final DeptService deptService;
    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final Clock clock;

    public LeaveService(
            LeaveGrantRepository repository,
            EmployeeRepository employees,
            DeptService deptService,
            JdbcClient jdbc,
            RakuSystemProperties system,
            Clock clock) {
        this.repository = repository;
        this.employees = employees;
        this.deptService = deptService;
        this.jdbc = jdbc;
        this.system = system;
        this.clock = clock;
    }

    /** 年休の対象（正社員・契約社員） */
    public static boolean eligible(Employee e) {
        return ELIGIBLE.contains(e.getType());
    }

    // ---------------------------------------------------------------- 自動付与

    /** 在籍している対象者全員の自動付与（定時任务）。付与した件数 */
    @Transactional
    public int grantAll() {
        var today = today();
        var count = 0;
        for (var e : employees.findAll()) {
            if (!eligible(e) || e.getHireDate().isAfter(today)) continue;
            if (e.getRetireDate() != null && e.getRetireDate().isBefore(today)) continue;
            count += ensureAutoGrants(e, today);
        }
        return count;
    }

    /** 社員を登録・変更したら、その時点までの自動付与をすぐ登録する（定時任务を待つと一覧・作業表の残日数が 0 のまま） */
    @EventListener
    @Transactional
    public void onEmployeeChanged(EmployeeChanged event) {
        var today = today();
        employees.findById(event.employeeId()).ifPresent(e -> {
            if (!e.getHireDate().isAfter(today)) ensureAutoGrants(e, today);
        });
    }

    /** 今日までの自動付与のうち、まだ有効で未登録のものを登録する（退職日より後の付与はしない） */
    @Transactional
    public int ensureAutoGrants(Employee e, LocalDate today) {
        if (!eligible(e)) return 0;
        var count = 0;
        for (var g : LeaveRules.autoGrants(e.getHireDate(), today)) {
            if (!g.date().plusYears(2).isAfter(today)) continue;
            if (e.getRetireDate() != null && g.date().isAfter(e.getRetireDate())) continue;
            if (repository.existsByEmployeeIdAndGrantDateAndKind(e.getId(), g.date(), LeaveGrant.Kind.AUTO)) continue;
            repository.save(new LeaveGrant(e.getId(), g.date(), g.days(), LeaveGrant.Kind.AUTO, null));
            count++;
        }
        if (count > 0) repository.flush();
        return count;
    }

    // ---------------------------------------------------------------- 作業表からの検査

    /** 作業表の年休・半休（明細の位置 → 日付と区分） */
    public record MonthUse(int index, LocalDate date, WorkCategory category) {}

    /**
     * 作業表を保存するときの検査：他の月の年休（未承認を含む）とこの月の年休を充当して、足りない最初の明細の位置を返す（足りれば -1）。
     * 自動付与がまだなら先に登録する
     */
    @Transactional
    public int shortage(Employee e, YearMonth month, List<MonthUse> uses) {
        if (uses.isEmpty()) return -1;
        ensureAutoGrants(e, today());
        var all = new ArrayList<Use>();
        for (var u : usages(List.of(e.getId())).getOrDefault(e.getId(), List.of()))
            if (!YearMonth.from(u.date()).equals(month)) all.add(new Use(u.date(), u.days(), true, null));
        for (var u : uses) all.add(new Use(u.date(), u.category().paidLeaveDays(), false, u.index()));
        var shortages = LeaveRules.allocate(repository.findByEmployeeIdOrderByGrantDateAsc(e.getId()), all)
                .shortages();
        return shortages.stream()
                .map(Use::key)
                .filter(Objects::nonNull)
                .mapToInt(k -> (Integer) k)
                .min()
                .orElse(-1);
    }

    /**
     * 作業表に出す残日数（対象外は null）。その月の末日時点：末日に有効な付与から、末日までの取得を差し引く
     * （後の月の取得は数えないので、過去の月を開いても当時の残日数になる）
     */
    public LeaveBalance balance(Employee e, YearMonth month) {
        if (!eligible(e)) return null;
        var asOf = month.atEndOfMonth();
        return balance(
                repository.findByEmployeeIdOrderByGrantDateAsc(e.getId()),
                usages(List.of(e.getId())).getOrDefault(e.getId(), List.of()).stream()
                        .filter(u -> !u.date().isAfter(asOf))
                        .toList(),
                asOf);
    }

    // ---------------------------------------------------------------- 参照

    /** 年休一覧：在籍している対象者（社員コード順） */
    public PageResult<LeaveRow> list(LeaveQuery q) {
        var page = q.page() == null || q.page() < 1 ? 1 : q.page();
        var pageSize = q.pageSize() == null || q.pageSize() < 1 ? 10 : Math.min(q.pageSize(), 100);
        var today = today();
        var sql = new StringBuilder("""
                select e.id, d.name as dept_name
                from employee e left join dept d on d.id = e.dept_id and d.deleted_at is null
                where e.deleted_at is null and e.type in ('REGULAR', 'CONTRACT')
                  and e.hire_date <= :today and (e.retire_date is null or e.retire_date >= :today)
                """);
        var params = new HashMap<String, Object>();
        params.put("today", today);
        if (q.deptId() != null) {
            sql.append(" and e.dept_id in (:depts)");
            params.put("depts", deptService.selfAndDescendants(q.deptId()));
        }
        if (q.keyword() != null && !q.keyword().isBlank()) {
            sql.append(" and (e.code ilike :kw or e.name ilike :kw or e.name_kana ilike :kw)");
            params.put("kw", "%" + q.keyword().strip() + "%");
        }
        sql.append(" order by e.code");
        var depts = new java.util.LinkedHashMap<UUID, String>();
        jdbc.sql(sql.toString()).params(params).query(rs -> {
            depts.put(rs.getObject("id", UUID.class), rs.getString("dept_name"));
        });
        var ids = new ArrayList<>(depts.keySet());
        var from = Math.min((page - 1) * pageSize, ids.size());
        var pageIds = ids.subList(from, Math.min(from + pageSize, ids.size()));
        var byId = employees.findAllById(pageIds).stream().collect(Collectors.toMap(Employee::getId, e -> e));
        var grants = repository.findByEmployeeIdInOrderByGrantDateAsc(pageIds).stream()
                .collect(Collectors.groupingBy(LeaveGrant::getEmployeeId));
        var usages = usages(pageIds);
        var rows = pageIds.stream()
                .map(id -> {
                    var e = byId.get(id);
                    var next = next(e, today);
                    return new LeaveRow(
                            id,
                            e.getCode(),
                            e.getName(),
                            e.getType(),
                            depts.get(id),
                            e.getHireDate(),
                            balance(grants.getOrDefault(id, List.of()), usages.getOrDefault(id, List.of()), today),
                            next == null ? null : next.date(),
                            next == null ? null : next.days());
                })
                .toList();
        return new PageResult<>(rows, ids.size(), page, pageSize);
    }

    /** 自分の年休（社員が紐付いていないユーザーは 404） */
    public LeaveDetail mine() {
        var userId = currentUserId();
        var e = employees.findByUserId(userId).orElseThrow(() -> ApiException.notFound("error.myEmployeeNotFound"));
        return detail(e);
    }

    /** 社員の年休（本人または leave:view） */
    public LeaveDetail get(UUID employeeId) {
        var e = employee(employeeId);
        if (!isSelf(e) && !permitted(PmsPermissions.LEAVE_VIEW)) throw forbidden();
        return detail(e);
    }

    private LeaveDetail detail(Employee e) {
        var today = today();
        var grants = repository.findByEmployeeIdOrderByGrantDateAsc(e.getId());
        var uses = usages(List.of(e.getId())).getOrDefault(e.getId(), List.of());
        var approved = LeaveRules.allocate(
                grants,
                uses.stream()
                        .filter(LeaveUsage::approved)
                        .map(u -> new Use(u.date(), u.days(), true, null))
                        .toList());
        var next = eligible(e) ? next(e, today) : null;
        return new LeaveDetail(
                e.getId(),
                e.getCode(),
                e.getName(),
                e.getHireDate(),
                eligible(e),
                balance(grants, uses, today),
                next == null ? null : next.date(),
                next == null ? null : next.days(),
                grants.reversed().stream()
                        .map(g -> new LeaveGrantResponse(
                                g.getId(),
                                g.getGrantDate(),
                                g.getExpireDate(),
                                g.getDays(),
                                approved.used(g.getId()).setScale(1),
                                g.getDays().subtract(approved.used(g.getId())).setScale(1),
                                g.getKind(),
                                g.getNote(),
                                !g.getExpireDate().isAfter(today),
                                g.getVersion()))
                        .toList(),
                uses.reversed(),
                permitted(PmsPermissions.LEAVE_EDIT));
    }

    // ---------------------------------------------------------------- 付与の追加・調整（leave:edit）

    @Transactional
    public LeaveDetail addGrant(UUID employeeId, LeaveGrantRequest r) {
        var e = employee(employeeId);
        if (!eligible(e)) throw ApiException.badRequest("error.leaveNotEligible");
        checkDays(r.days());
        repository.save(
                new LeaveGrant(e.getId(), r.grantDate(), r.days().setScale(1), LeaveGrant.Kind.MANUAL, note(r)));
        repository.flush();
        return detail(e);
    }

    @Transactional
    public LeaveDetail updateGrant(UUID id, LeaveGrantRequest r) {
        var g = find(id);
        OptimisticLock.check(r.version(), g.getVersion());
        checkDays(r.days());
        // 自動付与は付与日を変えない（変えると次の定時任务で同じ付与日の分がもう一度登録される）
        var date = g.getKind() == LeaveGrant.Kind.AUTO ? g.getGrantDate() : r.grantDate();
        g.update(date, r.days().setScale(1), note(r));
        checkCovered(g.getEmployeeId());
        repository.flush();
        return detail(employee(g.getEmployeeId()));
    }

    @Transactional
    public LeaveDetail deleteGrant(UUID id, long version) {
        var g = find(id);
        OptimisticLock.check(version, g.getVersion());
        if (g.getKind() == LeaveGrant.Kind.AUTO) throw ApiException.conflict("error.leaveGrantAuto");
        repository.delete(g);
        repository.flush();
        checkCovered(g.getEmployeeId());
        return detail(employee(g.getEmployeeId()));
    }

    /** 付与を減らした結果、入力済みの年休（未承認を含む）が足りなくなるなら変更しない */
    private void checkCovered(UUID employeeId) {
        var uses = usages(List.of(employeeId)).getOrDefault(employeeId, List.of()).stream()
                .map(u -> new Use(u.date(), u.days(), u.approved(), null))
                .toList();
        if (!LeaveRules.allocate(repository.findByEmployeeIdOrderByGrantDateAsc(employeeId), uses)
                .shortages()
                .isEmpty()) throw ApiException.conflict("error.leaveGrantInUse").withField("days");
    }

    private static void checkDays(BigDecimal days) {
        if (days.remainder(HALF).signum() != 0)
            throw ApiException.badRequest("error.leaveHalfDay").withField("days");
    }

    private static String note(LeaveGrantRequest r) {
        return r.note() == null || r.note().isBlank() ? null : r.note().strip();
    }

    // ---------------------------------------------------------------- 計算

    private static LeaveBalance balance(List<LeaveGrant> grants, List<LeaveUsage> uses, LocalDate today) {
        var approved = LeaveRules.allocate(
                grants,
                uses.stream()
                        .filter(LeaveUsage::approved)
                        .map(u -> new Use(u.date(), u.days(), true, null))
                        .toList());
        var valid = grants.stream().filter(g -> g.validOn(today)).toList();
        var granted = valid.stream().map(LeaveGrant::getDays).reduce(BigDecimal.ZERO, BigDecimal::add);
        var used = valid.stream().map(g -> approved.used(g.getId())).reduce(BigDecimal.ZERO, BigDecimal::add);
        var pending =
                uses.stream().filter(u -> !u.approved()).map(LeaveUsage::days).reduce(BigDecimal.ZERO, BigDecimal::add);
        return new LeaveBalance(
                granted.setScale(1), used.setScale(1), granted.subtract(used).setScale(1), pending.setScale(1));
    }

    private static LeaveRules.AutoGrant next(Employee e, LocalDate today) {
        var next = LeaveRules.nextAutoGrant(e.getHireDate(), today);
        return e.getRetireDate() != null && next.date().isAfter(e.getRetireDate()) ? null : next;
    }

    /** 社員ごとの年休・半休の取得（作業表に入っているもの、日付順） */
    private Map<UUID, List<LeaveUsage>> usages(Collection<UUID> employeeIds) {
        if (employeeIds.isEmpty()) return Map.of();
        var map = new HashMap<UUID, List<LeaveUsage>>();
        jdbc.sql("""
                        select wm.employee_id, we.work_date, we.category, wm.month, wm.status
                        from work_entry we
                                 join work_month wm on wm.id = we.month_id and wm.deleted_at is null
                        where we.deleted_at is null
                          and wm.employee_id in (:ids)
                          and we.category in ('PAID_LEAVE', 'HALF_PAID_LEAVE')
                        order by we.work_date
                        """).param("ids", employeeIds).query(rs -> {
            var category = WorkCategory.valueOf(rs.getString("category"));
            map.computeIfAbsent(rs.getObject("employee_id", UUID.class), k -> new ArrayList<>())
                    .add(new LeaveUsage(
                            rs.getObject("work_date", LocalDate.class),
                            category,
                            category.paidLeaveDays(),
                            "APPROVED".equals(rs.getString("status")),
                            YearMonth.from(rs.getObject("month", LocalDate.class))
                                    .toString()));
        });
        return map;
    }

    // ---------------------------------------------------------------- 共通

    private LocalDate today() {
        return LocalDate.now(clock.withZone(system.zone()));
    }

    private Employee employee(UUID id) {
        return employees.findById(id).orElseThrow(() -> ApiException.notFound("error.employeeNotFound"));
    }

    private LeaveGrant find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.leaveGrantNotFound"));
    }

    private static boolean isSelf(Employee e) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return e.getUserId() != null && auth != null && e.getUserId().toString().equals(auth.getName());
    }

    private static boolean permitted(String permission) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null
                && auth.getAuthorities().stream()
                        .anyMatch(a -> permission.equals(a.getAuthority()) || "*".equals(a.getAuthority()));
    }

    private static UUID currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        try {
            return UUID.fromString(auth.getName());
        } catch (RuntimeException ex) {
            throw forbidden();
        }
    }

    private static ApiException forbidden() {
        return new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
    }
}
