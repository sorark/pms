package com.sorark.pms.payroll;

import com.sorark.pms.company.CompanyService;
import com.sorark.pms.dept.Dept;
import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeBankAccountRepository;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.payable.ZenginService;
import com.sorark.pms.payable.ZenginService.Transfer;
import com.sorark.pms.payable.ZenginService.ZenginFile;
import com.sorark.pms.payroll.PayrollDtos.MyPayslipRow;
import com.sorark.pms.payroll.PayrollDtos.PayslipResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.money.Money;
import java.time.YearMonth;
import java.util.Comparator;
import java.util.Currency;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 給与明細の出力：明細書 PDF、本人の明細（確定した給与計算のものだけ）、給与の振込データ（全銀）。
 * 本人は社員に紐付いたユーザーで、他人の明細・確定前の明細は 404
 */
@Service
@Transactional(readOnly = true)
public class PayslipService {

    private static final Currency JPY = Currency.getInstance("JPY");

    /** PDF のファイル名と内容 */
    public record Pdf(String filename, byte[] content) {}

    private final PayrollService payroll;
    private final PayrollRunRepository runs;
    private final PayslipRepository payslips;
    private final EmployeeRepository employees;
    private final EmployeeBankAccountRepository accounts;
    private final DeptRepository depts;
    private final CompanyService company;
    private final PayslipPdfRenderer renderer;
    private final ZenginService zengin;

    public PayslipService(
            PayrollService payroll,
            PayrollRunRepository runs,
            PayslipRepository payslips,
            EmployeeRepository employees,
            EmployeeBankAccountRepository accounts,
            DeptRepository depts,
            CompanyService company,
            PayslipPdfRenderer renderer,
            ZenginService zengin) {
        this.payroll = payroll;
        this.runs = runs;
        this.payslips = payslips;
        this.employees = employees;
        this.accounts = accounts;
        this.depts = depts;
        this.company = company;
        this.renderer = renderer;
        this.zengin = zengin;
    }

    /** 人事：明細書 PDF（確定前は透かし入り） */
    public Pdf pdf(UUID runId, UUID id) {
        var run = payroll.run(runId);
        return pdf(run, payroll.slip(runId, id));
    }

    // ---------------------------------------------------------------- 本人

    /** 本人の明細の一覧（確定したもの、勤務月の新しい順）。社員に紐付いていないユーザーは空 */
    public List<MyPayslipRow> mine() {
        var me = myEmployeeId();
        if (me == null) return List.of();
        var slips = payslips.findByEmployeeId(me);
        if (slips.isEmpty()) return List.of();
        var confirmed = runs.findAllById(slips.stream().map(Payslip::getRunId).toList()).stream()
                .filter(r -> !r.isDraft())
                .collect(Collectors.toMap(PayrollRun::getId, Function.identity()));
        return slips.stream()
                .filter(s -> confirmed.containsKey(s.getRunId()))
                .map(s -> {
                    var run = confirmed.get(s.getRunId());
                    var c = s.getCurrency();
                    return new MyPayslipRow(
                            s.getId(),
                            YearMonth.from(run.getMonth()).toString(),
                            run.getPayDate(),
                            c,
                            Money.scaled(s.getGross(), c),
                            Money.scaled(s.getDeductions(), c),
                            Money.scaled(s.getNet(), c));
                })
                .sorted(Comparator.comparing(MyPayslipRow::month).reversed())
                .toList();
    }

    /** 本人の明細（社内向けの注意・手修正の印は含めない） */
    public PayslipResponse myPayslip(UUID id) {
        var slip = mySlip(id);
        var r = payroll.toResponse(payroll.run(slip.getRunId()), slip);
        return new PayslipResponse(
                r.id(),
                r.runId(),
                r.month(),
                r.payDate(),
                r.runStatus(),
                r.employeeId(),
                r.code(),
                r.name(),
                r.currency(),
                r.workHours(),
                r.overtimeHours(),
                r.holidayHours(),
                r.absenceDays(),
                r.scheduledDays(),
                r.hourlyUnit(),
                r.gross(),
                r.taxable(),
                r.deductions(),
                r.net(),
                List.of(),
                false,
                r.lines(),
                r.version(),
                r.updatedAt(),
                null);
    }

    public Pdf myPdf(UUID id) {
        var slip = mySlip(id);
        return pdf(payroll.run(slip.getRunId()), slip);
    }

    private Payslip mySlip(UUID id) {
        var me = myEmployeeId();
        return payslips.findById(id)
                .filter(s -> s.getEmployeeId().equals(me))
                .filter(s -> runs.findById(s.getRunId()).map(r -> !r.isDraft()).orElse(false))
                .orElseThrow(() -> ApiException.notFound("error.payslipNotFound"));
    }

    private UUID myEmployeeId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) return null;
        UUID userId;
        try {
            userId = UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
        return employees.findByUserId(userId).map(Employee::getId).orElse(null);
    }

    // ---------------------------------------------------------------- 振込

    /**
     * 給与の振込データ（総合振込 種別 21、取組日は支給日）。確定した給与計算だけ。差引支給額が 0 以下の社員は含めない。
     * 振込先は社員の振込口座（ない社員がいればエラー）
     */
    public ZenginFile zengin(UUID runId) {
        var run = payroll.run(runId);
        if (run.isDraft()) throw ApiException.conflict("error.payrollRunNotConfirmed");
        var slips = payslips.findByRunId(runId).stream()
                .filter(s -> s.getNet().signum() > 0)
                .toList();
        for (var s : slips) if (!s.getCurrency().equals(JPY)) throw ApiException.badRequest("error.zenginCurrency");
        Map<UUID, Employee> people = employees
                .findAllById(slips.stream().map(Payslip::getEmployeeId).toList())
                .stream()
                .collect(Collectors.toMap(Employee::getId, Function.identity()));
        var transfers = slips.stream()
                .sorted(Comparator.comparing(s -> people.get(s.getEmployeeId()).getCode()))
                .map(s -> {
                    var e = people.get(s.getEmployeeId());
                    var a = accounts.findByEmployeeId(e.getId())
                            .orElseThrow(() -> new ApiException(
                                    HttpStatus.BAD_REQUEST, "error.zenginAccountMissing", e.getName()));
                    return new Transfer(
                            a.getBankCode(),
                            a.getBranchCode(),
                            a.getAccountType(),
                            a.getAccountNumber(),
                            a.getAccountHolder(),
                            s.getNet(),
                            e.getName());
                })
                .toList();
        return zengin.writeSalary(run.getPayDate(), transfers);
    }

    // ---------------------------------------------------------------- PDF

    private Pdf pdf(PayrollRun run, Payslip s) {
        var e = employees.findById(s.getEmployeeId()).orElseThrow();
        var dept = e.getDeptId() == null
                ? null
                : depts.findById(e.getDeptId()).map(Dept::getName).orElse(null);
        var c = s.getCurrency();
        var slip = new PayslipPdfRenderer.Slip(
                YearMonth.from(run.getMonth()),
                run.getPayDate(),
                e.getCode(),
                e.getName(),
                dept,
                c,
                s.getScheduledDays(),
                s.getAbsenceDays(),
                s.getWorkHours(),
                s.getOvertimeHours(),
                s.getHolidayHours(),
                lines(s, PayslipLine.Kind.EARNING),
                lines(s, PayslipLine.Kind.DEDUCTION),
                Money.scaled(s.getGross(), c),
                Money.scaled(s.getTaxable(), c),
                Money.scaled(s.getDeductions(), c),
                Money.scaled(s.getNet(), c),
                !run.isDraft());
        return new Pdf(PayslipPdfRenderer.filename(slip), renderer.render(slip, company.get()));
    }

    private static List<PayslipLine> lines(Payslip s, PayslipLine.Kind kind) {
        return s.getLines().stream().filter(l -> l.kind() == kind).toList();
    }
}
