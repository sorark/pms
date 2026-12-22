package com.sorark.pms.yearend;

import static com.sorark.pms.yearend.YearEndDeclaration.JPY;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.dept.DeptService;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.employee.EmployeeType;
import com.sorark.pms.payroll.PayrollRunRepository;
import com.sorark.pms.payroll.PriorPaymentService;
import com.sorark.pms.yearend.YearEndDtos.DependentRequest;
import com.sorark.pms.yearend.YearEndDtos.DependentResponse;
import com.sorark.pms.yearend.YearEndDtos.YearEndApprovalRef;
import com.sorark.pms.yearend.YearEndDtos.YearEndPayload;
import com.sorark.pms.yearend.YearEndDtos.YearEndQuery;
import com.sorark.pms.yearend.YearEndDtos.YearEndReopenRequest;
import com.sorark.pms.yearend.YearEndDtos.YearEndRequest;
import com.sorark.pms.yearend.YearEndDtos.YearEndResponse;
import com.sorark.pms.yearend.YearEndDtos.YearEndResultResponse;
import com.sorark.pms.yearend.YearEndDtos.YearEndRow;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalRef;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
import com.sorark.raku.system.approval.ApprovalService;
import com.sorark.raku.system.approval.ApprovalStatus;
import com.sorark.raku.system.file.FileDtos.FileResponse;
import com.sorark.raku.system.file.FileService;
import com.sorark.raku.system.notification.Notification;
import com.sorark.raku.system.notification.NotificationService;
import com.sorark.raku.system.user.UserNames;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.Year;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 年末調整の申告（第 1 段階）。正社員・契約社員が自分の申告を入力・提出し、人事（payroll:edit）が承認すると確定する。
 * 本人はいつでも自分の申告を見られる。payroll:view は一覧と他人の申告、payroll:edit は代理入力と確定後の差し戻し。
 * 年税額は 12 月に支給する給与の計算で求める（{@code YearEndResult}、第 2 段階）
 */
@Service
@Transactional(readOnly = true)
public class YearEndService {

    static final String REOPENED = "yearend.reopened";

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(0);

    private final YearEndRepository repository;
    private final EmployeeRepository employees;
    private final DeptService deptService;
    private final ApprovalService approvals;
    private final NotificationService notifications;
    private final FileService files;
    private final UserNames userNames;
    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final YearEndResultRepository results;
    private final PayrollRunRepository payrollRuns;
    private final PriorPaymentService priorPayments;
    private final WithholdingSlipService withholdingSlips;
    private final Clock clock;

    public YearEndService(
            YearEndRepository repository,
            EmployeeRepository employees,
            DeptService deptService,
            @Lazy ApprovalService approvals,
            NotificationService notifications,
            FileService files,
            UserNames userNames,
            JdbcClient jdbc,
            RakuSystemProperties system,
            YearEndResultRepository results,
            PayrollRunRepository payrollRuns,
            PriorPaymentService priorPayments,
            WithholdingSlipService withholdingSlips,
            Clock clock) {
        this.repository = repository;
        this.employees = employees;
        this.deptService = deptService;
        this.approvals = approvals;
        this.notifications = notifications;
        this.files = files;
        this.userNames = userNames;
        this.jdbc = jdbc;
        this.system = system;
        this.results = results;
        this.payrollRuns = payrollRuns;
        this.priorPayments = priorPayments;
        this.withholdingSlips = withholdingSlips;
        this.clock = clock;
    }

    // ---------------------------------------------------------------- 参照

    /** 自分の申告（社員が紐付いていないユーザーは 404、正社員・契約社員以外は 400） */
    public YearEndResponse mine(Integer year) {
        var employee = employees
                .findByUserId(currentUserId())
                .orElseThrow(() -> ApiException.notFound("error.myEmployeeNotFound"));
        checkEligible(employee);
        return response(employee, year(year));
    }

    public YearEndResponse get(UUID employeeId, Integer year) {
        var employee = employee(employeeId);
        checkView(employee);
        checkEligible(employee);
        return response(employee, year(year));
    }

    public YearEndResponse get(UUID id) {
        var d = find(id);
        var employee = employee(d.getEmployeeId());
        checkView(employee);
        return response(employee, d.getYear());
    }

    /** 一覧：対象年の 12 月 31 日に在籍する正社員・契約社員ごとの申告（申告がない社員は未提出）。社員コード順 */
    public PageResult<YearEndRow> list(YearEndQuery q) {
        var year = year(q.year());
        var page = q.page() == null || q.page() < 1 ? 1 : q.page();
        var pageSize = q.pageSize() == null || q.pageSize() < 1 ? 10 : Math.min(q.pageSize(), 100);
        YearEndState state = null;
        if (q.status() != null && !q.status().isBlank()) {
            try {
                state = YearEndState.from(q.status());
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("error.badRequest");
            }
        }
        var sql = new StringBuilder("""
                select e.id, e.code, e.name, e.type, d.name as dept_name, y.id as declaration_id, y.status,
                       y.updated_at,
                       (select count(*) from year_end_dependent yd
                         where yd.declaration_id = y.id and yd.deleted_at is null) as dependents,
                       (select r.difference from year_end_result r
                         where r.declaration_id = y.id and r.deleted_at is null and r.excluded is null
                         order by r.created_at desc limit 1) as difference
                from employee e
                         left join dept d on d.id = e.dept_id and d.deleted_at is null
                         left join year_end_declaration y
                                   on y.employee_id = e.id and y.year = :year and y.deleted_at is null
                where e.deleted_at is null
                  and e.type in (:types)
                  and e.hire_date <= :yearEnd
                  and (e.retire_date is null or e.retire_date >= :yearEnd)
                """);
        var params = new HashMap<String, Object>();
        params.put("year", year);
        params.put("yearEnd", LocalDate.of(year, 12, 31));
        params.put(
                "types",
                Stream.of(EmployeeType.values())
                        .filter(EmployeeType::employed)
                        .map(Enum::name)
                        .toList());
        if (q.deptId() != null) {
            sql.append(" and e.dept_id in (:depts)");
            params.put("depts", deptService.selfAndDescendants(q.deptId()));
        }
        if (q.keyword() != null && !q.keyword().isBlank()) {
            sql.append(" and (e.code ilike :kw or e.name ilike :kw or e.name_kana ilike :kw)");
            params.put("kw", "%" + q.keyword().strip() + "%");
        }
        sql.append(" order by e.code");
        record Raw(
                UUID id,
                String code,
                String name,
                String type,
                String deptName,
                UUID declarationId,
                String status,
                Instant updatedAt,
                int dependents,
                BigDecimal difference) {}
        var raws = jdbc.sql(sql.toString())
                .params(params)
                .query((rs, i) -> {
                    Timestamp updated = rs.getTimestamp("updated_at");
                    return new Raw(
                            rs.getObject("id", UUID.class),
                            rs.getString("code"),
                            rs.getString("name"),
                            rs.getString("type"),
                            rs.getString("dept_name"),
                            rs.getObject("declaration_id", UUID.class),
                            rs.getString("status"),
                            updated == null ? null : updated.toInstant(),
                            rs.getInt("dependents"),
                            rs.getBigDecimal("difference"));
                })
                .list();
        var active = activeApprovals(
                raws.stream().map(Raw::declarationId).filter(Objects::nonNull).toList());
        var filter = state;
        var rows = raws.stream()
                .map(r -> new YearEndRow(
                        r.id(),
                        r.code(),
                        r.name(),
                        EmployeeType.valueOf(r.type()),
                        r.deptName(),
                        r.declarationId(),
                        state(r.status(), r.declarationId() == null ? null : active.get(r.declarationId())),
                        r.dependents(),
                        r.difference() == null ? null : Money.scaled(r.difference(), JPY),
                        r.updatedAt()))
                .filter(r -> filter == null || r.status() == filter)
                .toList();
        var from = Math.min((page - 1) * pageSize, rows.size());
        return new PageResult<>(
                rows.subList(from, Math.min(from + pageSize, rows.size())), rows.size(), page, pageSize);
    }

    // ---------------------------------------------------------------- 入力・提出

    /** 申告を保存する（配偶者・扶養親族は丸ごと入れ替え）。本人または代理入力、未提出か差し戻しのときだけ */
    @Transactional
    public YearEndResponse save(UUID employeeId, Integer year, YearEndRequest request) {
        var employee = employee(employeeId);
        checkEdit(employee);
        checkEligible(employee);
        var y = year(year);
        var d = repository.findByEmployeeIdAndYear(employeeId, y).orElse(null);
        if (d != null) {
            // 承認中・確定は版本号より先に知らせる（画面が古くても理由が分かるように）
            checkEditable(d);
            OptimisticLock.check(request.version(), d.getVersion());
        } else if (request.version() != null && request.version() != 0) {
            throw new ApiException(HttpStatus.CONFLICT, OptimisticLock.ERROR_CODE);
        }
        var values = values(request);
        var dependents = dependents(request.dependents());
        var fileIds = request.files() == null
                ? null
                : request.files().stream().distinct().toList();
        if (fileIds != null) {
            var known = d == null ? Set.<UUID>of() : Set.copyOf(d.getFileIds());
            var added = fileIds.stream().filter(f -> !known.contains(f)).toList();
            if (!added.isEmpty()
                    && files.list(added, SecurityContextHolder.getContext().getAuthentication())
                                    .size()
                            != added.size())
                throw ApiException.badRequest("error.fileNotFound").withField("files");
        }
        if (d == null) d = repository.save(new YearEndDeclaration(employeeId, y));
        d.update(values, dependents, fileIds);
        repository.flush();
        return response(employee, y);
    }

    /** 提出（承認申請）。まだ保存していない申告は提出できない（まず入力・保存する） */
    @Transactional
    public ApprovalResponse submit(UUID employeeId, Integer year, Long version) {
        var employee = employee(employeeId);
        checkEdit(employee);
        checkEligible(employee);
        var d = repository.findByEmployeeIdAndYear(employeeId, year(year)).orElse(null);
        if (d == null) {
            if (version != null && version != 0) throw new ApiException(HttpStatus.CONFLICT, OptimisticLock.ERROR_CODE);
            throw ApiException.badRequest("error.yearEndNotSaved");
        }
        OptimisticLock.check(version, d.getVersion());
        return approvals.submit(YearEndApproval.TYPE, new YearEndPayload(d.getId(), d.getVersion()));
    }

    /** 差し戻し後の再申請：修正後の最新の申告で申請し直す（申請した人だけ） */
    @Transactional
    public ApprovalResponse resubmit(UUID approvalId, Long version) {
        var current = approvals.payload(approvalId, YearEndPayload.class);
        var d = find(current.declarationId());
        checkEdit(employee(d.getEmployeeId()));
        return approvals.resubmit(approvalId, version, new YearEndPayload(d.getId(), d.getVersion()));
    }

    /** 確定した申告を差し戻す（人事）。本人に理由を通知する */
    @Transactional
    public YearEndResponse reopen(UUID id, YearEndReopenRequest request) {
        var d = find(id);
        OptimisticLock.check(request.version(), d.getVersion());
        if (d.getStatus() != YearEndDeclaration.Status.CONFIRMED)
            throw ApiException.conflict("error.yearEndNotConfirmed");
        d.reopen();
        repository.flush();
        var employee = employee(d.getEmployeeId());
        if (employee.getUserId() != null && !employee.getUserId().equals(currentUserIdOrNull()))
            notifications.notify(
                    List.of(employee.getUserId()),
                    Notification.of(
                                    REOPENED,
                                    String.valueOf(d.getYear()),
                                    request.reason().strip())
                            .link("/year-end?year=" + d.getYear()));
        return response(employee, d.getYear());
    }

    // ---------------------------------------------------------------- 承認（YearEndApproval から）

    /** 申請・再申請時の検査：申請時の版本号で、確定していないこと */
    void checkSubmittable(YearEndPayload p) {
        var d = find(p.declarationId());
        OptimisticLock.check(p.version(), d.getVersion());
        if (d.getStatus() == YearEndDeclaration.Status.CONFIRMED) throw ApiException.conflict("error.yearEndConfirmed");
    }

    /** 申請一覧の概要：社員コード 氏名 年 */
    String summary(YearEndPayload p) {
        var d = find(p.declarationId());
        var e = employee(d.getEmployeeId());
        return e.getCode() + " " + e.getName() + " " + d.getYear();
    }

    /** 承認されたとき：申請後に申告が変更されていたら承認しない */
    void approved(YearEndPayload p, UUID approverId) {
        var d = repository
                .findById(p.declarationId())
                .orElseThrow(() -> ApiException.conflict("error.approvalTargetChanged"));
        if (d.getVersion() != p.version() || d.getStatus() != YearEndDeclaration.Status.OPEN)
            throw ApiException.conflict("error.approvalTargetChanged");
        d.confirm(clock.instant(), approverId);
    }

    // ---------------------------------------------------------------- 検査・変換

    private YearEndDeclaration.Values values(YearEndRequest r) {
        var disability = r.selfDisability() == null ? Disability.NONE : r.selfDisability();
        // 同居特別障害者は扶養親族だけ
        if (disability == Disability.SPECIAL_COHABITING)
            throw ApiException.badRequest("error.badRequest").withField("selfDisability");
        return new YearEndDeclaration.Values(
                disability,
                r.widow() == null ? WidowStatus.NONE : r.widow(),
                Boolean.TRUE.equals(r.workingStudent()),
                amount(r.otherIncome(), "otherIncome"),
                amount(r.lifeNewGeneral(), "lifeNewGeneral"),
                amount(r.lifeOldGeneral(), "lifeOldGeneral"),
                amount(r.lifeCareMedical(), "lifeCareMedical"),
                amount(r.lifeNewPension(), "lifeNewPension"),
                amount(r.lifeOldPension(), "lifeOldPension"),
                amount(r.earthquake(), "earthquake"),
                amount(r.oldLongTerm(), "oldLongTerm"),
                amount(r.socialInsurance(), "socialInsurance"),
                amount(r.smallBusiness(), "smallBusiness"),
                amount(r.prevPayment(), "prevPayment"),
                amount(r.prevSocialInsurance(), "prevSocialInsurance"),
                amount(r.prevTax(), "prevTax"),
                amount(r.housingLoanCredit(), "housingLoanCredit"),
                blankToNull(r.prevCompany()),
                blankToNull(r.note()));
    }

    private List<YearEndDependent> dependents(List<DependentRequest> requests) {
        var list = new java.util.ArrayList<YearEndDependent>();
        var spouse = false;
        for (int i = 0; i < requests.size(); i++) {
            var r = requests.get(i);
            var field = "dependents[" + i + "]";
            // 配偶者は 1 人だけ
            if (r.relation() == DependentRelation.SPOUSE) {
                if (spouse)
                    throw ApiException.badRequest("error.yearEndSpouseDuplicate")
                            .withField(field + ".relation");
                spouse = true;
            }
            if (r.birthDate().isAfter(LocalDate.now(clock.withZone(system.zone()))))
                throw ApiException.badRequest("error.yearEndBirthDate").withField(field + ".birthDate");
            list.add(new YearEndDependent(
                    r.name().strip(),
                    blankToNull(r.nameKana()),
                    r.relation(),
                    r.birthDate(),
                    amount(r.income(), field + ".income"),
                    r.livingTogether() == null || r.livingTogether(),
                    r.disability() == null ? Disability.NONE : r.disability(),
                    Boolean.TRUE.equals(r.nonResident()),
                    blankToNull(r.note())));
        }
        return list;
    }

    /** 金額：省略は 0、円なので小数は不可 */
    private static BigDecimal amount(BigDecimal value, String field) {
        if (value == null) return BigDecimal.ZERO.setScale(2);
        try {
            Money.requireScale(value, JPY);
        } catch (ApiException e) {
            throw e.withField(field);
        }
        return value.setScale(2, RoundingMode.UNNECESSARY);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }

    private YearEndResponse response(Employee employee, int year) {
        var m = repository.findByEmployeeIdAndYear(employee.getId(), year).orElse(null);
        List<YearEndDependent> dependents;
        var copied = false;
        if (m != null) dependents = m.getDependents();
        else {
            // まだ申告がなければ前年の配偶者・扶養親族を引き継ぐ（保存すると今年の申告になる）
            dependents = repository
                    .findByEmployeeIdAndYear(employee.getId(), year - 1)
                    .map(YearEndDeclaration::getDependents)
                    .orElse(List.of());
            copied = !dependents.isEmpty();
        }
        var approval = m == null ? null : activeApprovals(List.of(m.getId())).get(m.getId());
        var state = state(m == null ? null : m.getStatus().name(), approval);
        var canEdit = isSelf(employee) || permitted(PmsPermissions.PAYROLL_EDIT);
        var names = m == null
                ? null
                : userNames.ofIds(Stream.of(m.getConfirmedBy(), m.getUpdatedBy())
                        .filter(Objects::nonNull)
                        .toList());
        return new YearEndResponse(
                m == null ? null : m.getId(),
                m == null ? 0 : m.getVersion(),
                employee.getId(),
                employee.getCode(),
                employee.getName(),
                year,
                state,
                approval == null ? null : new YearEndApprovalRef(approval.id(), state, approval.version()),
                canEdit && (state == YearEndState.OPEN || state == YearEndState.RETURNED),
                state == YearEndState.CONFIRMED && permitted(PmsPermissions.PAYROLL_EDIT),
                JPY,
                m == null ? Disability.NONE : m.getSelfDisability(),
                m == null ? WidowStatus.NONE : m.getWidow(),
                m != null && m.isWorkingStudent(),
                m == null ? ZERO : Money.scaled(m.getOtherIncome(), JPY),
                m == null ? ZERO : Money.scaled(m.getLifeNewGeneral(), JPY),
                m == null ? ZERO : Money.scaled(m.getLifeOldGeneral(), JPY),
                m == null ? ZERO : Money.scaled(m.getLifeCareMedical(), JPY),
                m == null ? ZERO : Money.scaled(m.getLifeNewPension(), JPY),
                m == null ? ZERO : Money.scaled(m.getLifeOldPension(), JPY),
                m == null ? ZERO : Money.scaled(m.getEarthquake(), JPY),
                m == null ? ZERO : Money.scaled(m.getOldLongTerm(), JPY),
                m == null ? ZERO : Money.scaled(m.getSocialInsurance(), JPY),
                m == null ? ZERO : Money.scaled(m.getSmallBusiness(), JPY),
                m == null ? ZERO : Money.scaled(m.getPrevPayment(), JPY),
                m == null ? ZERO : Money.scaled(m.getPrevSocialInsurance(), JPY),
                m == null ? ZERO : Money.scaled(m.getPrevTax(), JPY),
                m == null ? ZERO : Money.scaled(m.getHousingLoanCredit(), JPY),
                m == null ? null : m.getPrevCompany(),
                m == null ? null : m.getNote(),
                dependents.stream()
                        .map(dp -> new DependentResponse(
                                dp.name(),
                                dp.nameKana(),
                                dp.relation(),
                                dp.birthDate(),
                                Money.scaled(dp.income(), JPY),
                                dp.livingTogether(),
                                dp.disability(),
                                dp.nonResident(),
                                dp.note()))
                        .toList(),
                copied,
                fileList(m),
                m == null ? null : m.getConfirmedAt(),
                m == null || m.getConfirmedBy() == null ? null : names.name(m.getConfirmedBy()),
                m == null ? null : m.getUpdatedAt(),
                m == null || m.getUpdatedBy() == null ? null : names.name(m.getUpdatedBy()),
                m == null ? null : result(m, employee),
                withholdingSlips.available(employee.getId(), year));
    }

    /** 年税額の計算結果：人事（payroll:view）はいつでも、本人は給与計算の確定後 */
    private YearEndResultResponse result(YearEndDeclaration m, Employee employee) {
        var r = results.findFirstByDeclarationIdOrderByCreatedAtDesc(m.getId()).orElse(null);
        if (r == null) return null;
        var run = payrollRuns.findById(r.getRunId()).orElse(null);
        if (run == null) return null;
        var hr = permitted(PmsPermissions.PAYROLL_VIEW) || permitted(PmsPermissions.PAYROLL_EDIT);
        if (!hr && run.isDraft()) return null;
        return new YearEndResultResponse(
                run.getId(),
                YearMonth.from(run.getMonth()).toString(),
                run.getPayDate(),
                !run.isDraft(),
                r.getDeclarationVersion() != m.getVersion()
                        || m.getStatus() != YearEndDeclaration.Status.CONFIRMED
                        || priorPayments.changedSince(employee.getId(), m.getYear(), r.getCreatedAt()),
                r.getExcluded() == null ? null : r.getExcluded().name().toLowerCase(java.util.Locale.ROOT),
                Money.scaled(r.getSalary(), JPY),
                Money.scaled(r.getSalaryIncome(), JPY),
                Money.scaled(r.getIncomeAdjustment(), JPY),
                Money.scaled(r.getAdjustedIncome(), JPY),
                Money.scaled(r.getTotalIncome(), JPY),
                Money.scaled(r.getSocialInsurance(), JPY),
                Money.scaled(r.getLifeInsurance(), JPY),
                Money.scaled(r.getEarthquakeInsurance(), JPY),
                Money.scaled(r.getSpouseDeduction(), JPY),
                Money.scaled(r.getSpecificRelative(), JPY),
                Money.scaled(r.getDependentDeduction(), JPY),
                Money.scaled(r.getDisabilityDeduction(), JPY),
                Money.scaled(r.getWidowDeduction(), JPY),
                Money.scaled(r.getWorkingStudentDeduction(), JPY),
                Money.scaled(r.getBasicDeduction(), JPY),
                Money.scaled(r.getDeductionTotal(), JPY),
                Money.scaled(r.getTaxableIncome(), JPY),
                Money.scaled(r.getComputedTax(), JPY),
                Money.scaled(r.getHousingLoanCredit(), JPY),
                Money.scaled(r.getIncomeTax(), JPY),
                Money.scaled(r.getAnnualTax(), JPY),
                Money.scaled(r.getWithheldTax(), JPY),
                Money.scaled(r.getDifference(), JPY));
    }

    private List<FileResponse> fileList(YearEndDeclaration m) {
        if (m == null || m.getFileIds().isEmpty()) return List.of();
        var byId = files.list(m.getFileIds(), SecurityContextHolder.getContext().getAuthentication()).stream()
                .collect(Collectors.toMap(FileResponse::id, f -> f));
        return m.getFileIds().stream().map(byId::get).filter(Objects::nonNull).toList();
    }

    private Map<UUID, ApprovalRef> activeApprovals(List<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        var refs = approvals.active(
                YearEndApproval.TYPE,
                ids.stream().map(YearEndApproval::subjectKey).toList());
        var map = new HashMap<UUID, ApprovalRef>();
        for (var id : ids) {
            var ref = refs.get(YearEndApproval.subjectKey(id));
            if (ref != null) map.put(id, ref);
        }
        return map;
    }

    private static YearEndState state(String status, ApprovalRef approval) {
        if ("CONFIRMED".equals(status)) return YearEndState.CONFIRMED;
        if (approval == null) return YearEndState.OPEN;
        return approval.status() == ApprovalStatus.RETURNED ? YearEndState.RETURNED : YearEndState.PENDING;
    }

    private void checkEditable(YearEndDeclaration d) {
        if (d.getStatus() == YearEndDeclaration.Status.CONFIRMED) throw ApiException.conflict("error.yearEndConfirmed");
        var approval = activeApprovals(List.of(d.getId())).get(d.getId());
        if (approval != null && approval.status() == ApprovalStatus.PENDING)
            throw ApiException.conflict("error.yearEndPending");
    }

    // ---------------------------------------------------------------- 権限・共通

    /** 年末調整は正社員・契約社員だけ（BP・個人事業主は給与を支払わない） */
    private static void checkEligible(Employee e) {
        if (!e.getType().employed()) throw ApiException.badRequest("error.yearEndNotEligible");
    }

    private void checkView(Employee e) {
        if (!isSelf(e) && !permitted(PmsPermissions.PAYROLL_VIEW)) throw forbidden();
    }

    private void checkEdit(Employee e) {
        if (!isSelf(e) && !permitted(PmsPermissions.PAYROLL_EDIT)) throw forbidden();
    }

    private boolean isSelf(Employee e) {
        return e.getUserId() != null && e.getUserId().equals(currentUserIdOrNull());
    }

    private static boolean permitted(String permission) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null
                && auth.getAuthorities().stream()
                        .anyMatch(a -> permission.equals(a.getAuthority()) || "*".equals(a.getAuthority()));
    }

    private static ApiException forbidden() {
        return new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
    }

    private static UUID currentUserIdOrNull() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) return null;
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static UUID currentUserId() {
        var id = currentUserIdOrNull();
        if (id == null) throw forbidden();
        return id;
    }

    private Employee employee(UUID id) {
        return employees.findById(id).orElseThrow(() -> ApiException.notFound("error.employeeNotFound"));
    }

    private YearEndDeclaration find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.yearEndNotFound"));
    }

    /** 対象年（省略時は今年、業務時区） */
    private int year(Integer value) {
        if (value == null) return Year.now(clock.withZone(system.zone())).getValue();
        if (value < 2000 || value > 2100)
            throw ApiException.badRequest("error.badRequest").withField("year");
        return value;
    }
}
