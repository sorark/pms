package com.sorark.pms.worktime;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.calendar.CalendarService;
import com.sorark.pms.dept.DeptService;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.employee.EmployeeType;
import com.sorark.pms.leave.LeaveService;
import com.sorark.pms.leave.LeaveService.MonthUse;
import com.sorark.pms.worktime.WorkTimeDtos.PaidLeaveBalance;
import com.sorark.pms.worktime.WorkTimeDtos.WorkApproval;
import com.sorark.pms.worktime.WorkTimeDtos.WorkAssignment;
import com.sorark.pms.worktime.WorkTimeDtos.WorkBreakRequest;
import com.sorark.pms.worktime.WorkTimeDtos.WorkEntryRequest;
import com.sorark.pms.worktime.WorkTimeDtos.WorkEntryResponse;
import com.sorark.pms.worktime.WorkTimeDtos.WorkHoliday;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthPayload;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthQuery;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthRequest;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthResponse;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthRow;
import com.sorark.pms.worktime.WorkTimeDtos.WorkProject;
import com.sorark.pms.worktime.WorkTimeDtos.WorkProjectHours;
import com.sorark.pms.worktime.WorkTimeDtos.WorkReopenRequest;
import com.sorark.pms.worktime.WorkTimeDtos.WorkShiftResponse;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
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
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 作業時間（工数）。社員（BP・個人事業主を含む）が自分の作業表を月ごとに入力・提出し、承認者（worktime:approve）が承認する。
 * 閲覧は本人・worktime:view・worktime:approve、入力・提出は本人と代理入力（worktime:edit）。
 * 承認中は入力できず、承認済みは承認者が差し戻すまで変更できない。
 */
@Service
@Transactional(readOnly = true)
public class WorkTimeService {

    /** 承認者が差し戻したとき本人への通知 */
    static final String REOPENED = "worktime.reopened";

    /** 作業表を提出していない本人への通知（定時・一覧から） */
    static final String UNSUBMITTED = "worktime.unsubmitted";

    private static final int QUARTER = 15;
    private static final BigDecimal MINUTES_PER_HOUR = BigDecimal.valueOf(60);

    private final WorkMonthRepository repository;
    private final EmployeeRepository employees;
    private final DeptService deptService;
    private final ApprovalService approvals;
    private final NotificationService notifications;
    private final UserNames userNames;
    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final FileService files;
    private final CalendarService calendar;
    private final LeaveService leaves;
    private final Clock clock;

    public WorkTimeService(
            WorkMonthRepository repository,
            EmployeeRepository employees,
            DeptService deptService,
            @Lazy ApprovalService approvals,
            NotificationService notifications,
            UserNames userNames,
            JdbcClient jdbc,
            RakuSystemProperties system,
            FileService files,
            CalendarService calendar,
            LeaveService leaves,
            Clock clock) {
        this.repository = repository;
        this.employees = employees;
        this.deptService = deptService;
        this.approvals = approvals;
        this.notifications = notifications;
        this.userNames = userNames;
        this.jdbc = jdbc;
        this.system = system;
        this.files = files;
        this.calendar = calendar;
        this.leaves = leaves;
        this.clock = clock;
    }

    // ---------------------------------------------------------------- 参照

    /** 自分の作業表（社員が紐付いていないユーザーは 404） */
    public WorkMonthResponse mine(String month) {
        var employee = employees
                .findByUserId(currentUserId())
                .orElseThrow(() -> ApiException.notFound("error.myEmployeeNotFound"));
        return response(employee, month(month));
    }

    public WorkMonthResponse get(UUID employeeId, String month) {
        var employee = employee(employeeId);
        checkView(employee);
        return response(employee, month(month));
    }

    public WorkMonthResponse get(UUID id) {
        var m = find(id);
        var employee = employee(m.getEmployeeId());
        checkView(employee);
        return response(employee, YearMonth.from(m.getMonth()));
    }

    /** 作業時間一覧：在籍している社員ごとの作業表（作業表がない社員は未提出）。社員コード順 */
    public PageResult<WorkMonthRow> list(WorkMonthQuery q) {
        var ym = month(q.month());
        var page = q.page() == null || q.page() < 1 ? 1 : q.page();
        var pageSize = q.pageSize() == null || q.pageSize() < 1 ? 10 : Math.min(q.pageSize(), 100);
        WorkMonthState state = null;
        if (q.status() != null && !q.status().isBlank()) {
            try {
                state = WorkMonthState.from(q.status());
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("error.badRequest");
            }
        }
        var sql = new StringBuilder("""
                select e.id, e.code, e.name, e.type, d.name as dept_name, wm.id as month_id,
                       coalesce(wm.total_hours, 0) as total_hours, wm.status,
                       coalesce(wm.overtime_hours, 0) as overtime_hours, coalesce(wm.holiday_hours, 0) as holiday_hours,
                       coalesce(wm.leave_days, 0) as leave_days,
                       (select coalesce(sum(we.hours), 0) from work_entry we
                         where we.month_id = wm.id and we.deleted_at is null and we.category = 'ORDER') as order_hours,
                       (select count(distinct we.work_date) from work_entry we
                         where we.month_id = wm.id and we.deleted_at is null and we.start_time is not null) as days
                from employee e
                         left join dept d on d.id = e.dept_id and d.deleted_at is null
                         left join work_month wm on wm.employee_id = e.id and wm.month = :month and wm.deleted_at is null
                where e.deleted_at is null
                  and e.hire_date <= :monthEnd
                  and (e.retire_date is null or e.retire_date >= :month)
                """);
        var params = new HashMap<String, Object>();
        params.put("month", ym.atDay(1));
        params.put("monthEnd", ym.atEndOfMonth());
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
                UUID monthId,
                BigDecimal totalHours,
                BigDecimal orderHours,
                BigDecimal overtimeHours,
                BigDecimal holidayHours,
                BigDecimal leaveDays,
                String status,
                int days) {}
        var raws = jdbc.sql(sql.toString())
                .params(params)
                .query((rs, i) -> new Raw(
                        rs.getObject("id", UUID.class),
                        rs.getString("code"),
                        rs.getString("name"),
                        rs.getString("type"),
                        rs.getString("dept_name"),
                        rs.getObject("month_id", UUID.class),
                        rs.getBigDecimal("total_hours"),
                        rs.getBigDecimal("order_hours"),
                        rs.getBigDecimal("overtime_hours"),
                        rs.getBigDecimal("holiday_hours"),
                        rs.getBigDecimal("leave_days"),
                        rs.getString("status"),
                        rs.getInt("days")))
                .list();
        var active = activeApprovals(raws.stream()
                .map(Raw::monthId)
                .filter(java.util.Objects::nonNull)
                .toList());
        var projects = projectHours(raws.stream()
                .map(Raw::monthId)
                .filter(java.util.Objects::nonNull)
                .toList());
        var filter = state;
        var rows = raws.stream()
                .map(r -> new WorkMonthRow(
                        r.id(),
                        r.code(),
                        r.name(),
                        EmployeeType.valueOf(r.type()),
                        r.deptName(),
                        r.monthId(),
                        r.totalHours().setScale(2, RoundingMode.UNNECESSARY),
                        r.orderHours().setScale(2, RoundingMode.UNNECESSARY),
                        utilization(r.orderHours(), r.totalHours()),
                        r.days(),
                        r.overtimeHours().setScale(2, RoundingMode.UNNECESSARY),
                        r.holidayHours().setScale(2, RoundingMode.UNNECESSARY),
                        r.leaveDays().setScale(1, RoundingMode.UNNECESSARY),
                        r.monthId() == null ? List.of() : projects.getOrDefault(r.monthId(), List.of()),
                        state(r.status(), r.monthId() == null ? null : active.get(r.monthId()))))
                .filter(r -> filter == null || r.status() == filter)
                .toList();
        var from = Math.min((page - 1) * pageSize, rows.size());
        return new PageResult<>(
                rows.subList(from, Math.min(from + pageSize, rows.size())), rows.size(), page, pageSize);
    }

    /** 作業表ごとのプロジェクト別の時間：プロジェクトを指定した作業と、受注作業（受注のプロジェクト）。時間の多い順 */
    private Map<UUID, List<WorkProjectHours>> projectHours(List<UUID> monthIds) {
        if (monthIds.isEmpty()) return Map.of();
        var result = new HashMap<UUID, List<WorkProjectHours>>();
        jdbc.sql("""
                        select we.month_id, p.id, p.number, p.name, sum(we.hours) as hours
                        from work_entry we
                                 left join sales_order_line l on l.line_id = we.order_line_id and l.deleted_at is null
                                 left join sales_order so on so.id = l.order_id and so.deleted_at is null
                                 join project p on p.id = coalesce(we.project_id, so.project_id) and p.deleted_at is null
                        where we.month_id in (:ids) and we.deleted_at is null
                        group by we.month_id, p.id, p.number, p.name
                        order by we.month_id, sum(we.hours) desc, p.number
                        """)
                .param("ids", monthIds)
                .query((rs, i) -> {
                    result.computeIfAbsent(rs.getObject("month_id", UUID.class), k -> new ArrayList<>())
                            .add(new WorkProjectHours(
                                    rs.getObject("id", UUID.class),
                                    rs.getString("number"),
                                    rs.getString("name"),
                                    rs.getBigDecimal("hours").setScale(2, RoundingMode.UNNECESSARY)));
                    return 0;
                })
                .list();
        return result;
    }

    // ---------------------------------------------------------------- 入力・提出

    /** 作業表を保存する（明細を丸ごと入れ替え）。本人または代理入力、未提出か差し戻しのときだけ */
    @Transactional
    public WorkMonthResponse save(UUID employeeId, String month, WorkMonthRequest request) {
        var employee = employee(employeeId);
        checkEdit(employee);
        var ym = month(month);
        var m = repository.findByEmployeeIdAndMonth(employeeId, ym.atDay(1)).orElse(null);
        if (m != null) {
            // 承認中・承認済みは版本号より先に知らせる（画面が古くても理由が分かるように）
            checkEditable(m);
            OptimisticLock.check(request.version(), m.getVersion());
        } else if (request.version() != null && request.version() != 0) {
            throw new ApiException(HttpStatus.CONFLICT, OptimisticLock.ERROR_CODE);
        }
        write(employee, ym, m, request, request.entries(), request.files());
        return response(employee, ym);
    }

    /** 権限・状態を検査せずに保存する（演示数据用） */
    @Transactional
    public void saveDirectly(UUID employeeId, YearMonth ym, List<WorkEntryRequest> entries) {
        var employee = employee(employeeId);
        write(
                employee,
                ym,
                repository.findByEmployeeIdAndMonth(employeeId, ym.atDay(1)).orElse(null),
                null,
                entries,
                null);
    }

    /** fileIds が null のときは添付を変えない。標準作業時間・休憩時間帯は省略すると今の設定（新規は前月の設定） */
    private void write(
            Employee employee,
            YearMonth ym,
            WorkMonth m,
            WorkMonthRequest request,
            List<WorkEntryRequest> requests,
            List<UUID> fileIds) {
        var shifts = shifts(employee, ym, m, request);
        var entries = entries(employee, ym, m, requests, shifts);
        if (fileIds != null) {
            var known = m == null ? Set.<UUID>of() : Set.copyOf(m.getFileIds());
            var added =
                    fileIds.stream().filter(f -> !known.contains(f)).distinct().toList();
            if (!added.isEmpty()
                    && files.list(added, SecurityContextHolder.getContext().getAuthentication())
                                    .size()
                            != added.size())
                throw ApiException.badRequest("error.fileNotFound").withField("files");
        }
        if (m == null) m = repository.save(new WorkMonth(employee.getId(), ym.atDay(1)));
        m.replaceShifts(shifts);
        m.replaceEntries(entries);
        if (fileIds != null) m.replaceFiles(fileIds.stream().distinct().toList());
        repository.flush();
    }

    /** 提出（承認申請）。作業表がまだないときは明細なしで作る */
    @Transactional
    public ApprovalResponse submit(UUID employeeId, String month, Long version) {
        var employee = employee(employeeId);
        checkEdit(employee);
        var ym = month(month);
        var m = repository.findByEmployeeIdAndMonth(employeeId, ym.atDay(1)).orElse(null);
        // 作業がひとつもない作業表は提出できない（まず入力・保存する）
        if (m == null) {
            if (version != null && version != 0) throw new ApiException(HttpStatus.CONFLICT, OptimisticLock.ERROR_CODE);
            throw ApiException.badRequest("error.worktimeEmpty");
        }
        OptimisticLock.check(version, m.getVersion());
        if (m.getEntries().isEmpty()) throw ApiException.badRequest("error.worktimeEmpty");
        return approvals.submit(WorkMonthApproval.TYPE, new WorkMonthPayload(m.getId(), m.getVersion()));
    }

    /** 差し戻し後の再申請：修正後の最新の作業表で申請し直す（申請した人だけ） */
    @Transactional
    public ApprovalResponse resubmit(UUID approvalId, Long version) {
        var current = approvals.payload(approvalId, WorkMonthPayload.class);
        var m = find(current.workMonthId());
        checkEdit(employee(m.getEmployeeId()));
        if (m.getEntries().isEmpty()) throw ApiException.badRequest("error.worktimeEmpty");
        return approvals.resubmit(approvalId, version, new WorkMonthPayload(m.getId(), m.getVersion()));
    }

    /** 承認済みの作業表を差し戻す（承認者）。本人に理由を通知する */
    @Transactional
    public WorkMonthResponse reopen(UUID id, WorkReopenRequest request) {
        var m = find(id);
        OptimisticLock.check(request.version(), m.getVersion());
        if (m.getStatus() != WorkMonth.Status.APPROVED) throw ApiException.conflict("error.worktimeNotApproved");
        m.reopen();
        repository.flush();
        var employee = employee(m.getEmployeeId());
        var ym = YearMonth.from(m.getMonth());
        if (employee.getUserId() != null && !employee.getUserId().equals(currentUserId()))
            notifications.notify(
                    List.of(employee.getUserId()),
                    Notification.of(REOPENED, ym, request.reason().strip()).link("/worktime?month=" + ym));
        return response(employee, ym);
    }

    // ---------------------------------------------------------------- 未提出の通知

    /**
     * 対象月の作業表を提出していない社員（未提出・差し戻し、作業表がない社員を含む）に系统内通知とメールを送り、通知した人数を返す。
     * 対象はその月に在籍し、ログインアカウントのある社員。deptId（下位部署を含む）・employeeIds で絞り込める。
     * 操作者本人と無効なユーザーには送られない（NotificationService の規則）。定時任务と一覧の「未提出者に通知」から呼ぶ。
     */
    @Transactional
    public int remind(WorkTimeDtos.WorkRemindRequest request) {
        return remindUnsubmitted(month(request.month()), request.deptId(), request.employeeIds());
    }

    @Transactional
    public int remindUnsubmitted(YearMonth ym, UUID deptId, Collection<UUID> employeeIds) {
        var sql = new StringBuilder("""
                select e.user_id, wm.id as month_id, wm.status
                from employee e
                         left join work_month wm on wm.employee_id = e.id and wm.month = :month and wm.deleted_at is null
                where e.deleted_at is null
                  and e.user_id is not null
                  and e.hire_date <= :monthEnd
                  and (e.retire_date is null or e.retire_date >= :month)
                """);
        var params = new HashMap<String, Object>();
        params.put("month", ym.atDay(1));
        params.put("monthEnd", ym.atEndOfMonth());
        if (deptId != null) {
            sql.append(" and e.dept_id in (:depts)");
            params.put("depts", deptService.selfAndDescendants(deptId));
        }
        if (employeeIds != null && !employeeIds.isEmpty()) {
            sql.append(" and e.id in (:ids)");
            params.put("ids", employeeIds);
        }
        record Raw(UUID userId, UUID monthId, String status) {}
        var raws = jdbc.sql(sql.toString())
                .params(params)
                .query((rs, i) -> new Raw(
                        rs.getObject("user_id", UUID.class),
                        rs.getObject("month_id", UUID.class),
                        rs.getString("status")))
                .list();
        var active = activeApprovals(raws.stream()
                .map(Raw::monthId)
                .filter(java.util.Objects::nonNull)
                .toList());
        var operator = currentUserIdOrNull();
        var recipients = raws.stream()
                .filter(r -> {
                    var s = state(r.status(), r.monthId() == null ? null : active.get(r.monthId()));
                    return s == WorkMonthState.OPEN || s == WorkMonthState.RETURNED;
                })
                .map(Raw::userId)
                .filter(id -> !id.equals(operator))
                .distinct()
                .toList();
        if (recipients.isEmpty()) return 0;
        notifications.notify(
                recipients,
                Notification.of(UNSUBMITTED, ym).link("/worktime?month=" + ym).withMail());
        return recipients.size();
    }

    // ---------------------------------------------------------------- 承認（WorkMonthApproval から）

    /** 申請・再申請時の検査：申請時の版本号で、承認済みでないこと */
    void checkSubmittable(WorkMonthPayload p) {
        var m = find(p.workMonthId());
        OptimisticLock.check(p.version(), m.getVersion());
        if (m.getStatus() == WorkMonth.Status.APPROVED) throw ApiException.conflict("error.worktimeApproved");
    }

    /** 申請一覧の概要：社員コード 氏名 対象月 合計時間 */
    /** 承認者を決める部署：作業表の社員の所属部署 */
    UUID approvalDept(WorkMonthPayload p) {
        return employee(find(p.workMonthId()).getEmployeeId()).getDeptId();
    }

    String summary(WorkMonthPayload p) {
        var m = find(p.workMonthId());
        var e = employee(m.getEmployeeId());
        return e.getCode() + " " + e.getName() + " " + YearMonth.from(m.getMonth()) + " "
                + m.getTotalHours().stripTrailingZeros().toPlainString() + "h";
    }

    /** 承認されたとき：申請後に作業表が変更されていたら承認しない */
    void approved(WorkMonthPayload p, UUID approverId) {
        var m = repository
                .findById(p.workMonthId())
                .orElseThrow(() -> ApiException.conflict("error.approvalTargetChanged"));
        if (m.getVersion() != p.version() || m.getStatus() != WorkMonth.Status.OPEN)
            throw ApiException.conflict("error.approvalTargetChanged");
        m.approve(clock.instant(), approverId);
        // 年休の残日数は SQL で集計するので、承認をすぐ反映する
        repository.flush();
    }

    /** 承認を経ずに承認済みにする（演示数据用） */
    @Transactional
    public void approveDirectly(UUID employeeId, YearMonth month, UUID approverId) {
        var m = repository
                .findByEmployeeIdAndMonth(employeeId, month.atDay(1))
                .orElseThrow(() -> ApiException.notFound("error.notFound"));
        m.approve(clock.instant(), approverId);
        repository.flush();
    }

    // ---------------------------------------------------------------- 明細の検査・計算

    /** 保存するシフト表：請求の値（検査する）、省略時は今の設定、新規は前月の設定、それもなければ既定値 */
    private List<WorkShift> shifts(Employee employee, YearMonth ym, WorkMonth m, WorkMonthRequest request) {
        if (request == null || request.shifts() == null) {
            var base = m != null
                    ? m
                    : repository
                            .findByEmployeeIdAndMonth(
                                    employee.getId(), ym.minusMonths(1).atDay(1))
                            .orElse(null);
            return base == null ? WorkMonth.DEFAULT_SHIFTS : base.getShifts();
        }
        var result = new ArrayList<WorkShift>();
        for (int i = 0; i < request.shifts().size(); i++) {
            var r = request.shifts().get(i);
            var field = "shifts[" + i + "].";
            if (!quarter(r.start()) || !quarter(r.end()) || !r.end().isAfter(r.start()))
                throw ApiException.badRequest("error.worktimeStandard").withField(field + "end");
            var breaks = (r.breaks() == null ? List.<WorkBreakRequest>of() : r.breaks())
                    .stream()
                            .sorted(Comparator.comparing(WorkBreakRequest::start))
                            .map(b -> new WorkBreak(b.start(), b.end()))
                            .toList();
            for (int k = 0; k < breaks.size(); k++) {
                var b = breaks.get(k);
                if (!quarter(b.start())
                        || !quarter(b.end())
                        || !b.end().isAfter(b.start())
                        || (k > 0 && b.start().isBefore(breaks.get(k - 1).end())))
                    throw ApiException.badRequest("error.worktimeBreakPeriod").withField(field + "breaks");
            }
            var name = r.name() == null || r.name().isBlank() ? null : r.name().strip();
            result.add(WorkShift.of(name, r.start(), r.end(), breaks));
        }
        return result;
    }

    private List<WorkEntry> entries(
            Employee employee, YearMonth ym, WorkMonth m, List<WorkEntryRequest> requests, List<WorkShift> shifts) {
        var assignments = assignments(employee.getId(), ym).stream()
                .collect(Collectors.toMap(WorkAssignment::orderLineId, a -> a, (a, b) -> a));
        var projects = projects(m).stream().collect(Collectors.toMap(WorkProject::id, p -> p));
        var holidays = calendar.holidays(ym.atDay(1), ym.atEndOfMonth());
        var leaveAllowed = LeaveService.eligible(employee);
        var result = new ArrayList<Indexed>();
        for (int i = 0; i < requests.size(); i++) {
            var r = requests.get(i);
            var field = "entries[" + i + "].";
            if (!YearMonth.from(r.date()).equals(ym))
                throw ApiException.badRequest("error.worktimeDateOutOfMonth").withField(field + "date");
            // 在籍期間（入社日〜退職日）の外の日は入力できない
            if (r.date().isBefore(employee.getHireDate())
                    || (employee.getRetireDate() != null && r.date().isAfter(employee.getRetireDate())))
                throw ApiException.badRequest("error.worktimeNotEmployed").withField(field + "date");
            var holiday = CalendarService.isWeekend(r.date()) || holidays.containsKey(r.date());
            var note = r.note() == null || r.note().isBlank() ? null : r.note().strip();
            if (r.category().isLeave()) {
                if (!leaveAllowed)
                    throw ApiException.badRequest("error.worktimeLeaveNotEligible")
                            .withField(field + "category");
                if (holiday)
                    throw ApiException.badRequest("error.worktimeLeaveHoliday").withField(field + "category");
                var zero = BigDecimal.ZERO.setScale(2);
                result.add(new Indexed(
                        i,
                        new WorkEntry(r.date(), r.category(), null, null, null, null, 0, zero, zero, zero, note, 0)));
                continue;
            }
            if (r.startTime() == null)
                throw ApiException.badRequest("validation.required").withField(field + "startTime");
            if (r.endTime() == null)
                throw ApiException.badRequest("validation.required").withField(field + "endTime");
            var breakMinutes = r.breakMinutes() == null ? 0 : r.breakMinutes();
            if (!quarter(r.startTime()))
                throw ApiException.badRequest("error.worktimeQuarter").withField(field + "startTime");
            if (!quarter(r.endTime()))
                throw ApiException.badRequest("error.worktimeQuarter").withField(field + "endTime");
            if (breakMinutes % QUARTER != 0)
                throw ApiException.badRequest("error.worktimeQuarter").withField(field + "breakMinutes");
            if (!r.endTime().isAfter(r.startTime()))
                throw ApiException.badRequest("error.worktimeTimeOrder").withField(field + "endTime");
            var minutes = (int) Duration.between(r.startTime(), r.endTime()).toMinutes() - breakMinutes;
            if (minutes <= 0)
                throw ApiException.badRequest("error.worktimeBreak").withField(field + "breakMinutes");
            UUID lineId = null;
            if (r.category() == WorkCategory.ORDER) {
                if (r.orderLineId() == null)
                    throw ApiException.badRequest("validation.required").withField(field + "orderLineId");
                var a = assignments.get(r.orderLineId());
                if (a == null || r.date().isBefore(a.startDate()) || r.date().isAfter(a.endDate()))
                    throw ApiException.badRequest("error.worktimeOrderLine").withField(field + "orderLineId");
                lineId = r.orderLineId();
            }
            UUID projectId = null;
            if (r.category().needsProject()) {
                if (r.projectId() == null)
                    throw ApiException.badRequest("validation.required").withField(field + "projectId");
                var p = projects.get(r.projectId());
                // 社内開発は社内プロジェクト、プロジェクト作業・提案は顧客のプロジェクト
                if (p == null || p.internal() != (r.category() == WorkCategory.INTERNAL))
                    throw ApiException.badRequest("error.worktimeProject").withField(field + "projectId");
                projectId = r.projectId();
            }
            var shiftNo = r.shift() == null ? 0 : r.shift();
            if (shiftNo >= shifts.size())
                throw ApiException.badRequest("error.worktimeShift").withField(field + "shift");
            var shift = shifts.get(shiftNo);
            var overtime = holiday
                    ? 0
                    : WorkHours.overtimeMinutes(
                            r.startTime(), r.endTime(), minutes, shift.start(), shift.end(), shift.breakList());
            result.add(new Indexed(
                    i,
                    new WorkEntry(
                            r.date(),
                            r.category(),
                            lineId,
                            projectId,
                            r.startTime(),
                            r.endTime(),
                            breakMinutes,
                            hours(minutes),
                            hours(overtime),
                            hours(holiday ? minutes : 0),
                            note,
                            shiftNo)));
        }
        result.sort(Comparator.comparing((Indexed x) -> x.entry().date())
                .thenComparing(x -> x.entry().startTime(), Comparator.nullsFirst(Comparator.naturalOrder())));
        for (int i = 1; i < result.size(); i++) {
            var prev = result.get(i - 1);
            var cur = result.get(i);
            if (!prev.entry().date().equals(cur.entry().date())) continue;
            // 終日の休暇の日は他の行を入れられない。休暇は一日 1 つ
            if (prev.entry().category().isFullDayLeave()
                    || cur.entry().category().isFullDayLeave()
                    || (prev.entry().category().isLeave()
                            && cur.entry().category().isLeave()))
                throw ApiException.badRequest("error.worktimeLeaveConflict")
                        .withField("entries[" + cur.index() + "].category");
            // 作業は一日 1 行（休暇は前に並ぶので、作業同士は隣り合う。後の行に表示）
            if (!prev.entry().category().isLeave())
                throw ApiException.badRequest("error.worktimeOneWorkPerDay")
                        .withField("entries[" + cur.index() + "].date");
        }
        // 年休の残日数（他の月の入力済みの年休を含めて足りること）
        var paid = result.stream()
                .filter(x -> x.entry().category().paidLeaveDays().signum() > 0)
                .map(x -> new MonthUse(x.index(), x.entry().date(), x.entry().category()))
                .toList();
        var short_ = leaves.shortage(employee, ym, paid);
        if (short_ >= 0)
            throw ApiException.badRequest("error.leaveInsufficient").withField("entries[" + short_ + "].category");
        return result.stream().map(Indexed::entry).toList();
    }

    private static BigDecimal hours(int minutes) {
        return BigDecimal.valueOf(minutes).divide(MINUTES_PER_HOUR, 2, RoundingMode.UNNECESSARY);
    }

    private record Indexed(int index, WorkEntry entry) {}

    private static boolean quarter(LocalTime t) {
        return t.getSecond() == 0 && t.getNano() == 0 && t.getMinute() % QUARTER == 0;
    }

    /** 作業対象に選べる受注明細：担当要員が本人で、受注・完了の受注、明細期間（空は受注期間）がその月にかかるもの */
    public List<WorkAssignment> assignments(UUID employeeId, YearMonth ym) {
        return jdbc.sql("""
                        select l.line_id, so.id as order_id, so.number, so.title, p.name as partner_name, l.item,
                               coalesce(l.start_date, so.start_date) as start_date,
                               coalesce(l.end_date, so.end_date) as end_date
                        from sales_order_line l
                                 join sales_order so on so.id = l.order_id and so.deleted_at is null
                                 join partner p on p.id = so.partner_id
                        where l.deleted_at is null
                          and l.employee_id = :employeeId
                          and so.status in ('ORDERED', 'COMPLETED')
                          and coalesce(l.start_date, so.start_date) <= :monthEnd
                          and coalesce(l.end_date, so.end_date) >= :month
                        order by so.number, l.sort_order
                        """)
                .param("employeeId", employeeId)
                .param("month", ym.atDay(1))
                .param("monthEnd", ym.atEndOfMonth())
                .query((rs, i) -> new WorkAssignment(
                        rs.getObject("line_id", UUID.class),
                        rs.getObject("order_id", UUID.class),
                        rs.getString("number"),
                        rs.getString("title"),
                        rs.getString("partner_name"),
                        rs.getString("item"),
                        rs.getObject("start_date", LocalDate.class),
                        rs.getObject("end_date", LocalDate.class)))
                .list();
    }

    /**
     * 社内開発・提案に選べるプロジェクト：提案中・進行中のプロジェクトと、その月の明細が指定しているプロジェクト
     * （後から完了・失注になっても、その月を保存し直せるように）。番号順
     */
    private List<WorkProject> projects(WorkMonth m) {
        var used = m == null
                ? List.<UUID>of()
                : m.getEntries().stream()
                        .map(WorkEntry::projectId)
                        .filter(java.util.Objects::nonNull)
                        .distinct()
                        .toList();
        return jdbc.sql("""
                        select id, number, name, type from project
                        where deleted_at is null
                          and (status in ('PROPOSAL', 'ACTIVE') or id in (:used))
                        order by number
                        """)
                .param("used", used.isEmpty() ? List.of(new UUID(0, 0)) : used)
                .query((rs, i) -> new WorkProject(
                        rs.getObject("id", UUID.class),
                        rs.getString("number"),
                        rs.getString("name"),
                        "INTERNAL".equals(rs.getString("type"))))
                .list();
    }

    /** 明細が参照する受注明細の受注番号・品目（担当が外れた明細も表示できるように ID で引く） */
    private Map<UUID, String[]> lineLabels(Collection<UUID> lineIds) {
        if (lineIds.isEmpty()) return Map.of();
        var map = new HashMap<UUID, String[]>();
        jdbc.sql("""
                        select l.line_id, so.number, l.item
                        from sales_order_line l join sales_order so on so.id = l.order_id
                        where l.line_id in (:ids) and l.deleted_at is null
                        """).param("ids", lineIds).query(rs -> {
            map.put(rs.getObject("line_id", UUID.class), new String[] {rs.getString("number"), rs.getString("item")});
        });
        return map;
    }

    // ---------------------------------------------------------------- 応答

    /** 添付（保存した順、読めないファイルは除く） */
    private List<FileResponse> fileList(WorkMonth m) {
        if (m == null || m.getFileIds().isEmpty()) return List.of();
        var byId = files.list(m.getFileIds(), SecurityContextHolder.getContext().getAuthentication()).stream()
                .collect(Collectors.toMap(FileResponse::id, f -> f));
        return m.getFileIds().stream()
                .map(byId::get)
                .filter(java.util.Objects::nonNull)
                .toList();
    }

    private WorkMonthResponse response(Employee employee, YearMonth ym) {
        var m = repository
                .findByEmployeeIdAndMonth(employee.getId(), ym.atDay(1))
                .orElse(null);
        var approval = m == null ? null : activeApprovals(List.of(m.getId())).get(m.getId());
        var state = state(m == null ? null : m.getStatus().name(), approval);
        var canEdit = isSelf(employee) || permitted(PmsPermissions.WORKTIME_EDIT);
        var entries = m == null ? List.<WorkEntry>of() : m.getEntries();
        var zero = BigDecimal.ZERO.setScale(2);
        var total = m == null ? zero : m.getTotalHours();
        var overtime = m == null ? zero : m.getOvertimeHours();
        var holidayHours = m == null ? zero : m.getHolidayHours();
        var shifts = m == null ? shifts(employee, ym, null, null) : m.getShifts();
        var balance = leaves.balance(employee, ym);
        var orderHours = entries.stream()
                .filter(e -> e.category() == WorkCategory.ORDER)
                .map(WorkEntry::hours)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
        var labels = lineLabels(entries.stream()
                .map(WorkEntry::orderLineId)
                .filter(java.util.Objects::nonNull)
                .collect(Collectors.toSet()));
        var projects = projects(m);
        var projectMap = projects.stream().collect(Collectors.toMap(WorkProject::id, p -> p));
        var names = m == null
                ? null
                : userNames.ofIds(java.util.stream.Stream.of(m.getApprovedBy(), m.getUpdatedBy())
                        .filter(java.util.Objects::nonNull)
                        .toList());
        return new WorkMonthResponse(
                m == null ? null : m.getId(),
                m == null ? 0 : m.getVersion(),
                employee.getId(),
                employee.getCode(),
                employee.getName(),
                ym.toString(),
                state,
                approval == null ? null : new WorkApproval(approval.id(), state, approval.version()),
                total,
                orderHours,
                utilization(orderHours, total),
                (int) entries.stream()
                        .filter(e -> !e.category().isLeave())
                        .map(WorkEntry::date)
                        .distinct()
                        .count(),
                total.subtract(overtime).subtract(holidayHours),
                overtime,
                holidayHours,
                m == null ? BigDecimal.ZERO.setScale(1) : m.getLeaveDays(),
                shifts.stream().map(WorkShiftResponse::from).toList(),
                calendar.holidays(ym.atDay(1), ym.atEndOfMonth()).entrySet().stream()
                        .map(h -> new WorkHoliday(h.getKey(), h.getValue()))
                        .toList(),
                LeaveService.eligible(employee),
                balance == null ? null : new PaidLeaveBalance(balance.remaining(), balance.pending()),
                entries.stream()
                        .map(e -> {
                            var label = e.orderLineId() == null ? null : labels.get(e.orderLineId());
                            var project = e.projectId() == null ? null : projectMap.get(e.projectId());
                            return new WorkEntryResponse(
                                    e.date(),
                                    e.category(),
                                    e.orderLineId(),
                                    label == null ? null : label[0],
                                    label == null ? null : label[1],
                                    e.projectId(),
                                    project == null ? null : project.number(),
                                    project == null ? null : project.name(),
                                    e.startTime(),
                                    e.endTime(),
                                    e.breakMinutes(),
                                    e.hours(),
                                    e.overtimeHours(),
                                    e.holidayHours(),
                                    e.note(),
                                    e.shift());
                        })
                        .toList(),
                fileList(m),
                assignments(employee.getId(), ym),
                projects,
                canEdit && (state == WorkMonthState.OPEN || state == WorkMonthState.RETURNED),
                state == WorkMonthState.APPROVED && permitted(PmsPermissions.WORKTIME_APPROVE),
                m == null ? null : m.getApprovedAt(),
                m == null || m.getApprovedBy() == null ? null : names.name(m.getApprovedBy()),
                m == null ? null : m.getUpdatedAt(),
                m == null || m.getUpdatedBy() == null ? null : names.name(m.getUpdatedBy()));
    }

    /** 稼働率（%）：受注作業の時間 ÷ 合計時間、小数 1 位で四捨五入。合計が 0 なら null */
    static BigDecimal utilization(BigDecimal orderHours, BigDecimal totalHours) {
        if (totalHours == null || totalHours.signum() == 0) return null;
        return orderHours.multiply(BigDecimal.valueOf(100)).divide(totalHours, 1, RoundingMode.HALF_UP);
    }

    private Map<UUID, ApprovalRef> activeApprovals(List<UUID> monthIds) {
        if (monthIds.isEmpty()) return Map.of();
        var refs = approvals.active(
                WorkMonthApproval.TYPE,
                monthIds.stream().map(WorkMonthApproval::subjectKey).toList());
        var map = new HashMap<UUID, ApprovalRef>();
        for (var id : monthIds) {
            var ref = refs.get(WorkMonthApproval.subjectKey(id));
            if (ref != null) map.put(id, ref);
        }
        return map;
    }

    private static WorkMonthState state(String status, ApprovalRef approval) {
        if ("APPROVED".equals(status)) return WorkMonthState.APPROVED;
        if (approval == null) return WorkMonthState.OPEN;
        return approval.status() == ApprovalStatus.RETURNED ? WorkMonthState.RETURNED : WorkMonthState.PENDING;
    }

    private void checkEditable(WorkMonth m) {
        if (m.getStatus() == WorkMonth.Status.APPROVED) throw ApiException.conflict("error.worktimeApproved");
        var approval = activeApprovals(List.of(m.getId())).get(m.getId());
        if (approval != null && approval.status() == ApprovalStatus.PENDING)
            throw ApiException.conflict("error.worktimePending");
    }

    // ---------------------------------------------------------------- 権限・共通

    private void checkView(Employee e) {
        if (!isSelf(e) && !permitted(PmsPermissions.WORKTIME_VIEW) && !permitted(PmsPermissions.WORKTIME_APPROVE))
            throw forbidden();
    }

    private void checkEdit(Employee e) {
        if (!isSelf(e) && !permitted(PmsPermissions.WORKTIME_EDIT)) throw forbidden();
    }

    private boolean isSelf(Employee e) {
        return e.getUserId() != null && e.getUserId().equals(currentUserIdOrNull());
    }

    private static boolean permitted(String permission) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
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

    private WorkMonth find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.worktimeNotFound"));
    }

    /** yyyy-MM（省略時は今月、業務時区） */
    private YearMonth month(String value) {
        if (value == null || value.isBlank()) return YearMonth.now(clock.withZone(system.zone()));
        try {
            return YearMonth.parse(value.strip());
        } catch (DateTimeParseException e) {
            throw ApiException.badRequest("error.badRequest").withField("month");
        }
    }
}
