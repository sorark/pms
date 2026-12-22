package com.sorark.pms.payroll;

import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.raku.core.csv.CsvWriter;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 給与計算の CSV：1 行 1 社員（社員コード順）。支給・控除の列は明細行の名称ごと（その月に出てくる順）で、
 * 同じ名称の行は合計する
 */
@Component
class PayrollExportJob implements JobHandler<PayrollExportJob.Params> {

    static final String TYPE = "payroll.export";

    /** 対象の給与計算 */
    public record Params(UUID runId) {}

    // PayrollService は通知（→ 任务）に依存するので使わない（循環参照になる）
    private final PayrollRunRepository runs;
    private final PayslipRepository payslips;
    private final EmployeeRepository employees;
    private final TransactionTemplate readOnly;

    PayrollExportJob(
            PayrollRunRepository runs,
            PayslipRepository payslips,
            EmployeeRepository employees,
            PlatformTransactionManager transactionManager) {
        this.runs = runs;
        this.payslips = payslips;
        this.employees = employees;
        this.readOnly = new TransactionTemplate(transactionManager);
        this.readOnly.setReadOnly(true);
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    /** 任务在事务外执行：明细行是延迟加载的集合，所以在只读事务中读取并做成各行，写出结果文件在事务外（写文件要插入记录） */
    @Override
    public void run(Params params, JobContext ctx) {
        var csv = readOnly.execute(status -> rows(params, ctx));
        ctx.writeResult(csv.fileName(), out -> {
            try (var writer = new CsvWriter(out)) {
                for (var row : csv.rows()) writer.row(row);
            }
        });
        ctx.message("job.payrollExport.done", csv.month());
    }

    private record Csv(String month, String fileName, List<String[]> rows) {}

    /** 明細を読み、CSV の行（見出しを含む）を作る */
    private Csv rows(Params params, JobContext ctx) {
        var run = runs.findById(params.runId()).orElseThrow(() -> ApiException.notFound("error.payrollRunNotFound"));
        var month = YearMonth.from(run.getMonth()).toString();
        var people = new HashMap<UUID, Employee>();
        var list = payslips.findByRunId(run.getId());
        for (var e :
                employees.findAllById(list.stream().map(Payslip::getEmployeeId).toList())) people.put(e.getId(), e);
        var sorted = list.stream()
                .sorted(Comparator.comparing(s -> people.get(s.getEmployeeId()).getCode()))
                .toList();
        var earnings = new LinkedHashSet<String>();
        var deductions = new LinkedHashSet<String>();
        for (var s : sorted)
            for (var l : s.getLines()) (l.kind() == PayslipLine.Kind.EARNING ? earnings : deductions).add(l.name());

        var rows = new ArrayList<String[]>();
        var header = new ArrayList<String>(List.of(
                ctx.text("payroll.csv.code"),
                ctx.text("payroll.csv.name"),
                ctx.text("payroll.csv.workHours"),
                ctx.text("payroll.csv.overtimeHours"),
                ctx.text("payroll.csv.holidayHours"),
                ctx.text("payroll.csv.absenceDays")));
        header.addAll(earnings);
        header.add(ctx.text("payroll.csv.gross"));
        header.add(ctx.text("payroll.csv.taxable"));
        header.addAll(deductions);
        header.add(ctx.text("payroll.csv.deductions"));
        header.add(ctx.text("payroll.csv.net"));
        rows.add(header.toArray(String[]::new));
        for (var s : sorted) {
            var e = people.get(s.getEmployeeId());
            var c = s.getCurrency();
            var amounts = new HashMap<String, BigDecimal>();
            for (var l : s.getLines()) amounts.merge(l.kind() + "/" + l.name(), l.amount(), BigDecimal::add);
            var row = new ArrayList<String>(List.of(
                    e.getCode(),
                    e.getName(),
                    plain(s.getWorkHours()),
                    plain(s.getOvertimeHours()),
                    plain(s.getHolidayHours()),
                    plain(s.getAbsenceDays())));
            for (var name : earnings) row.add(amount(amounts, PayslipLine.Kind.EARNING, name, c));
            row.add(Money.scaled(s.getGross(), c).toPlainString());
            row.add(Money.scaled(s.getTaxable(), c).toPlainString());
            for (var name : deductions) row.add(amount(amounts, PayslipLine.Kind.DEDUCTION, name, c));
            row.add(Money.scaled(s.getDeductions(), c).toPlainString());
            row.add(Money.scaled(s.getNet(), c).toPlainString());
            rows.add(row.toArray(String[]::new));
        }
        return new Csv(month, "payroll-" + month.replace("-", "") + ".csv", rows);
    }

    private static String amount(
            Map<String, BigDecimal> amounts, PayslipLine.Kind kind, String name, java.util.Currency c) {
        var v = amounts.get(kind + "/" + name);
        return v == null ? null : Money.scaled(v, c).toPlainString();
    }

    private static String plain(BigDecimal v) {
        return v == null ? null : v.stripTrailingZeros().toPlainString();
    }
}
