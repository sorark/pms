package com.sorark.pms.payroll;

import com.sorark.pms.calendar.CalendarService;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.employee.EmployeeType;
import com.sorark.pms.payroll.PayrollDtos.MissingEmployee;
import com.sorark.pms.payroll.PayrollDtos.PayrollRunCreateRequest;
import com.sorark.pms.payroll.PayrollDtos.PayrollRunDetail;
import com.sorark.pms.payroll.PayrollDtos.PayrollRunResponse;
import com.sorark.pms.payroll.PayrollDtos.PayrollRunUpdateRequest;
import com.sorark.pms.payroll.PayrollDtos.PayslipLineItem;
import com.sorark.pms.payroll.PayrollDtos.PayslipResponse;
import com.sorark.pms.payroll.PayrollDtos.PayslipSummary;
import com.sorark.pms.payroll.PayrollDtos.PayslipUpdateRequest;
import com.sorark.pms.salary.EmployeeSalary;
import com.sorark.pms.salary.EmployeeSalaryRepository;
import com.sorark.pms.salary.ResidentTax;
import com.sorark.pms.salary.ResidentTaxRepository;
import com.sorark.pms.worktime.WorkCategory;
import com.sorark.pms.worktime.WorkEntry;
import com.sorark.pms.worktime.WorkMonth;
import com.sorark.pms.worktime.WorkMonthRepository;
import com.sorark.pms.yearend.YearEndResult;
import com.sorark.pms.yearend.YearEndResultRepository;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.notification.Notification;
import com.sorark.raku.system.notification.NotificationService;
import com.sorark.raku.system.user.UserNames;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 毎月の給与計算：勤務月の給与計算を作ると、その月に在籍していて給与設定のある正社員・契約社員の明細を計算する。
 * 下書きの間は再計算・明細の修正ができ、確定すると変更できない（差し戻しで下書きに戻す）
 */
@Service
@Transactional(readOnly = true)
public class PayrollService {

    private static final Set<String> SORTABLE = Set.of("month");
    /** 支給日の既定：翌月のこの日（休日なら前の営業日） */
    static final int DEFAULT_PAY_DAY = 25;
    /** 確定の通知（本人へ） */
    static final String PAYSLIP_NOTIFICATION = "payroll.payslip";

    private final PayrollRunRepository runs;
    private final PayslipRepository payslips;
    private final PayrollRateRepository rates;
    private final WithholdingTaxTable taxTable;
    private final EmployeeRepository employees;
    private final EmployeeSalaryRepository salaries;
    private final ResidentTaxRepository residentTaxes;
    private final WorkMonthRepository workMonths;
    private final CalendarService calendar;
    private final UserNames userNames;
    private final NotificationService notifications;
    private final YearEndSettlement yearEnd;
    private final YearEndResultRepository yearEndResults;
    private final Clock clock;

    public PayrollService(
            PayrollRunRepository runs,
            PayslipRepository payslips,
            PayrollRateRepository rates,
            WithholdingTaxTable taxTable,
            EmployeeRepository employees,
            EmployeeSalaryRepository salaries,
            ResidentTaxRepository residentTaxes,
            WorkMonthRepository workMonths,
            CalendarService calendar,
            UserNames userNames,
            NotificationService notifications,
            YearEndSettlement yearEnd,
            YearEndResultRepository yearEndResults,
            Clock clock) {
        this.runs = runs;
        this.payslips = payslips;
        this.rates = rates;
        this.taxTable = taxTable;
        this.employees = employees;
        this.salaries = salaries;
        this.residentTaxes = residentTaxes;
        this.workMonths = workMonths;
        this.calendar = calendar;
        this.userNames = userNames;
        this.notifications = notifications;
        this.yearEnd = yearEnd;
        this.yearEndResults = yearEndResults;
        this.clock = clock;
    }

    public PageResult<PayrollRunResponse> list(Integer page, Integer pageSize) {
        var result = runs.findAll(Pageables.of(page, pageSize, "month.desc", SORTABLE));
        var names = userNames.of(result.getContent());
        var ids = result.getContent().stream().map(PayrollRun::getId).toList();
        var slips = ids.isEmpty()
                ? Map.<UUID, List<Payslip>>of()
                : payslips.findByRunIdIn(ids).stream().collect(Collectors.groupingBy(Payslip::getRunId));
        return PageResult.of(result, r -> PayrollRunResponse.from(r, slips.getOrDefault(r.getId(), List.of()), names));
    }

    public PayrollRunDetail get(UUID id) {
        var run = run(id);
        var slips = payslips.findByRunId(id);
        var month = YearMonth.from(run.getMonth());
        var people = employees
                .findAllById(slips.stream().map(Payslip::getEmployeeId).toList())
                .stream()
                .collect(Collectors.toMap(Employee::getId, e -> e));
        var summaries = slips.stream()
                .map(s -> {
                    var e = people.get(s.getEmployeeId());
                    var c = s.getCurrency();
                    return new PayslipSummary(
                            s.getId(),
                            e.getId(),
                            e.getCode(),
                            e.getName(),
                            e.getDeptId(),
                            Money.scaled(s.getGross(), c),
                            Money.scaled(s.getDeductions(), c),
                            Money.scaled(s.getNet(), c),
                            c,
                            s.getWarnings(),
                            s.isAdjusted());
                })
                .sorted(Comparator.comparing(PayslipSummary::code))
                .toList();
        var included = slips.stream().map(Payslip::getEmployeeId).collect(Collectors.toSet());
        var missing = eligible(month).stream()
                .filter(e -> !included.contains(e.getId()))
                .map(e -> new MissingEmployee(e.getId(), e.getCode(), e.getName()))
                .toList();
        return new PayrollRunDetail(PayrollRunResponse.from(run, slips, userNames.of(run)), summaries, missing);
    }

    @Transactional
    public PayrollRunDetail create(PayrollRunCreateRequest r) {
        var month = YearMonth.parse(r.month());
        if (runs.existsByMonth(month.atDay(1)))
            throw ApiException.conflict("error.payrollRunExists").withField("month");
        var payDate = r.payDate() == null ? defaultPayDate(month) : r.payDate();
        var run = runs.save(new PayrollRun(month.atDay(1), payDate, note(r.note())));
        runs.flush();
        calculateAll(run);
        return get(run.getId());
    }

    @Transactional
    public PayrollRunDetail update(UUID id, PayrollRunUpdateRequest r) {
        var run = draft(id, r.version());
        run.update(r.payDate(), note(r.note()));
        runs.flush();
        // 支給日で住民税の月・税額表の年が変わる
        calculateAll(run);
        return get(id);
    }

    /** 全員を計算し直す（人事の修正も破棄する）。在籍・給与設定の変化も反映する */
    @Transactional
    public PayrollRunDetail recalculate(UUID id, long version) {
        var run = draft(id, version);
        calculateAll(run);
        return get(id);
    }

    @Transactional
    public PayrollRunDetail confirm(UUID id, long version) {
        var run = draft(id, version);
        if (payslips.findByRunId(id).isEmpty()) throw ApiException.badRequest("error.payrollRunEmpty");
        run.confirm(currentUserId(), clock.instant());
        runs.flush();
        notifyConfirmed(run);
        return get(id);
    }

    @Transactional
    public PayrollRunDetail reopen(UUID id, long version) {
        var run = run(id);
        OptimisticLock.check(version, run.getVersion());
        if (run.isDraft()) throw ApiException.conflict("error.payrollRunNotConfirmed");
        run.reopen();
        runs.flush();
        return get(id);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var run = draft(id, version);
        yearEndResults.deleteAll(yearEndResults.findByRunId(id));
        payslips.deleteAll(payslips.findByRunId(id));
        runs.delete(run);
    }

    public PayslipResponse payslip(UUID runId, UUID id) {
        var run = run(runId);
        return toResponse(run, slip(runId, id));
    }

    /** 人事による明細の修正（行を置き換える。合計は後台で計算） */
    @Transactional
    public PayslipResponse adjust(UUID runId, UUID id, PayslipUpdateRequest r) {
        var run = draft(runId, null);
        var slip = slip(runId, id);
        OptimisticLock.check(r.version(), slip.getVersion());
        var lines = new ArrayList<PayslipLine>();
        for (int i = 0; i < r.lines().size(); i++) {
            var l = r.lines().get(i);
            try {
                Money.requireScale(l.amount(), slip.getCurrency());
            } catch (ApiException e) {
                throw e.withField("lines[" + i + "].amount");
            }
            if (l.kind() == PayslipLine.Kind.DEDUCTION
                    && l.amount().signum() < 0
                    && !YearEndSettlement.LINE_CODE.equals(l.code().strip()))
                throw ApiException.badRequest("validation.range").withField("lines[" + i + "].amount");
            lines.add(new PayslipLine(
                    l.kind(),
                    l.code().strip(),
                    l.name().strip(),
                    l.amount(),
                    l.kind() == PayslipLine.Kind.EARNING && l.taxable()));
        }
        slip.adjust(lines);
        payslips.flush();
        return toResponse(run, slip);
    }

    /** 一人の明細を自動計算に戻す */
    @Transactional
    public PayslipResponse recalculatePayslip(UUID runId, UUID id, long version) {
        var run = draft(runId, null);
        var slip = slip(runId, id);
        OptimisticLock.check(version, slip.getVersion());
        var month = YearMonth.from(run.getMonth());
        var employee = employees.findById(slip.getEmployeeId()).orElseThrow();
        var salary = salaryAt(List.of(employee.getId()), month).get(employee.getId());
        if (salary == null) throw ApiException.badRequest("error.salaryMissing");
        yearEndResults.deleteAll(yearEndResults.findByPayslipIdIn(List.of(slip.getId())));
        yearEndResults.flush();
        applyCalculation(run, employee, salary, rate(month), slip);
        payslips.flush();
        return toResponse(run, slip);
    }

    private void calculateAll(PayrollRun run) {
        var month = YearMonth.from(run.getMonth());
        var rate = rate(month);
        var people = eligible(month);
        var current = salaryAt(people.stream().map(Employee::getId).toList(), month);
        var existing =
                payslips.findByRunId(run.getId()).stream().collect(Collectors.toMap(Payslip::getEmployeeId, s -> s));
        // 年末調整の計算結果は明細とともに作り直す
        yearEndResults.deleteAll(yearEndResults.findByRunId(run.getId()));
        // 論理削除の UPDATE は INSERT の後に実行されるので、一意索引に当たらないよう先に反映する
        yearEndResults.flush();
        for (var e : people) {
            var salary = current.get(e.getId());
            var slip = existing.remove(e.getId());
            if (salary == null) {
                if (slip != null) payslips.delete(slip);
                continue;
            }
            if (slip == null) slip = new Payslip(run.getId(), e.getId());
            applyCalculation(run, e, salary, rate, slip);
        }
        // 対象外になった社員（退職日の変更・種別の変更など）
        payslips.deleteAll(existing.values());
        payslips.flush();
    }

    /** 明細を計算して保存する。12 月に支給する給与は年末調整の過不足も精算し、計算結果を残す */
    private void applyCalculation(PayrollRun run, Employee e, EmployeeSalary salary, PayrollRate rate, Payslip slip) {
        var settled = yearEnd.apply(run, e, salary, calculate(run, e, salary, rate));
        slip.apply(settled.result());
        var saved = payslips.save(slip);
        if (settled.yearEnd() != null)
            yearEndResults.save(
                    new YearEndResult(saved.getId(), run.getId(), settled.declaration(), settled.yearEnd()));
    }

    private PayrollCalculator.Result calculate(PayrollRun run, Employee e, EmployeeSalary salary, PayrollRate rate) {
        var month = YearMonth.from(run.getMonth());
        var payMonth = YearMonth.from(run.getPayDate());
        var residentTax =
                residentTaxes
                        .findByEmployeeIdInAndFiscalYear(List.of(e.getId()), ResidentTax.fiscalYearOf(payMonth))
                        .stream()
                        .findFirst()
                        .map(t -> t.amountFor(payMonth))
                        .orElse(null);
        var year = run.getPayDate().getYear();
        Function<BigDecimal, java.util.Optional<BigDecimal>> tax =
                amount -> taxTable.tax(year, amount, salary.getTaxColumn(), salary.getDependents());
        return PayrollCalculator.calculate(new PayrollCalculator.Input(
                month,
                salary,
                rate,
                e.getBirthDate(),
                e.getHireDate(),
                e.getRetireDate(),
                work(e.getId(), month),
                scheduledDays(month),
                residentTax,
                tax));
    }

    private PayrollCalculator.Work work(UUID employeeId, YearMonth month) {
        return workMonths
                .findByEmployeeIdAndMonth(employeeId, month.atDay(1))
                .map(PayrollService::work)
                .orElse(PayrollCalculator.Work.none());
    }

    static PayrollCalculator.Work work(WorkMonth m) {
        var absence = m.getEntries().stream()
                .filter(x -> x.category() == WorkCategory.ABSENCE)
                .map(WorkEntry::date)
                .distinct()
                .count();
        return new PayrollCalculator.Work(
                m.getStatus() == WorkMonth.Status.APPROVED,
                m.getTotalHours(),
                m.getOvertimeHours(),
                m.getHolidayHours(),
                BigDecimal.valueOf(absence));
    }

    /** 所定労働日数：土日・会社の休日を除いた日数 */
    int scheduledDays(YearMonth month) {
        var holidays = calendar.holidays(month.atDay(1), month.atEndOfMonth());
        var days = 0;
        for (var d = month.atDay(1); !d.isAfter(month.atEndOfMonth()); d = d.plusDays(1))
            if (!CalendarService.isWeekend(d) && !holidays.containsKey(d)) days++;
        return days;
    }

    /** 既定の支給日：翌月 25 日、土日・会社の休日なら前の営業日 */
    LocalDate defaultPayDate(YearMonth month) {
        var date = month.plusMonths(1).atDay(DEFAULT_PAY_DAY);
        var holidays = calendar.holidays(date.minusDays(14), date);
        while (CalendarService.isWeekend(date) || holidays.containsKey(date)) date = date.minusDays(1);
        return date;
    }

    /** 勤務月に在籍している正社員・契約社員（社員番号順） */
    private List<Employee> eligible(YearMonth month) {
        var first = month.atDay(1);
        var last = month.atEndOfMonth();
        return employees.findAll().stream()
                .filter(e -> e.getType() == EmployeeType.REGULAR || e.getType() == EmployeeType.CONTRACT)
                .filter(e -> e.getHireDate() == null || !e.getHireDate().isAfter(last))
                .filter(e -> e.getRetireDate() == null || !e.getRetireDate().isBefore(first))
                .sorted(Comparator.comparing(Employee::getCode))
                .toList();
    }

    private Map<UUID, EmployeeSalary> salaryAt(List<UUID> employeeIds, YearMonth month) {
        var result = new HashMap<UUID, EmployeeSalary>();
        if (employeeIds.isEmpty()) return result;
        for (var s :
                salaries.findByEmployeeIdInAndStartMonthLessThanEqualOrderByStartMonthDesc(employeeIds, month.atDay(1)))
            result.putIfAbsent(s.getEmployeeId(), s);
        return result;
    }

    private PayrollRate rate(YearMonth month) {
        return rates.findFirstByStartMonthLessThanEqualOrderByStartMonthDesc(month.atDay(1))
                .orElseThrow(() -> ApiException.badRequest("error.payrollRateMissing"));
    }

    PayslipResponse toResponse(PayrollRun run, Payslip s) {
        var e = employees.findById(s.getEmployeeId()).orElseThrow();
        var c = s.getCurrency();
        return new PayslipResponse(
                s.getId(),
                run.getId(),
                YearMonth.from(run.getMonth()).toString(),
                run.getPayDate(),
                run.getStatus(),
                e.getId(),
                e.getCode(),
                e.getName(),
                c,
                s.getWorkHours(),
                s.getOvertimeHours(),
                s.getHolidayHours(),
                s.getAbsenceDays(),
                s.getScheduledDays(),
                s.getHourlyUnit(),
                Money.scaled(s.getGross(), c),
                Money.scaled(s.getTaxable(), c),
                Money.scaled(s.getDeductions(), c),
                Money.scaled(s.getNet(), c),
                s.getWarnings(),
                s.isAdjusted(),
                s.getLines().stream()
                        .map(l -> new PayslipLineItem(
                                l.kind(), l.code(), l.name(), Money.scaled(l.amount(), c), l.taxable()))
                        .toList(),
                s.getVersion(),
                s.getUpdatedAt(),
                userNames.of(s).name(s.getUpdatedBy()));
    }

    Payslip slip(UUID runId, UUID id) {
        return payslips.findById(id)
                .filter(s -> s.getRunId().equals(runId))
                .orElseThrow(() -> ApiException.notFound("error.payslipNotFound"));
    }

    PayrollRun run(UUID id) {
        return runs.findById(id).orElseThrow(() -> ApiException.notFound("error.payrollRunNotFound"));
    }

    /** 下書きの給与計算（確定済みは 409）。version が null のときは版本号を検査しない（明細の操作） */
    private PayrollRun draft(UUID id, Long version) {
        var run = run(id);
        if (version != null) OptimisticLock.check(version, run.getVersion());
        if (!run.isDraft()) throw ApiException.conflict("error.payrollRunConfirmed");
        return run;
    }

    /** 確定したら明細の本人（ユーザーのある社員）に通知する。差し戻して再確定したときも改めて通知する */
    private void notifyConfirmed(PayrollRun run) {
        var users =
                employees
                        .findAllById(payslips.findByRunId(run.getId()).stream()
                                .map(Payslip::getEmployeeId)
                                .toList())
                        .stream()
                        .map(Employee::getUserId)
                        .filter(Objects::nonNull)
                        .toList();
        if (users.isEmpty()) return;
        notifications.notify(
                users,
                Notification.of(
                                PAYSLIP_NOTIFICATION,
                                YearMonth.from(run.getMonth()).toString(),
                                run.getPayDate().toString())
                        .link("/payslips"));
    }

    private static String note(String note) {
        return note == null || note.isBlank() ? null : note.strip();
    }

    private static UUID currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        try {
            return auth == null ? null : UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
