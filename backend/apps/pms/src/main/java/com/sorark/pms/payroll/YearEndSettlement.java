package com.sorark.pms.payroll;

import com.sorark.pms.employee.Employee;
import com.sorark.pms.salary.EmployeeSalary;
import com.sorark.pms.salary.TaxColumn;
import com.sorark.pms.yearend.YearEndCalculator;
import com.sorark.pms.yearend.YearEndDeclaration;
import com.sorark.pms.yearend.YearEndDependent;
import com.sorark.pms.yearend.YearEndRepository;
import com.sorark.pms.yearend.YearEndRules;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/**
 * 年末調整の精算：12 月に支給する給与で、確定した申告のある社員（甲欄）の年税額を計算し、徴収済みの税額との過不足を明細の「年末調整過不足」行（控除、負は還付）にする。
 *
 * <p>12 月の給与も通常の月分として税額を計算した上で精算する（国税庁の ㋺ の方法）。年の給与・社会保険料・徴収税額は、支給日がその年の他の給与明細 + この明細 + 導入前の給与支払実績 + 申告の前職分
 */
@Component
class YearEndSettlement {

    /** 警告：申告が確定していない（年末調整しない） */
    static final String NOT_CONFIRMED = "year_end_not_confirmed";
    /** 警告：給与 2,000 万円超などで年末調整の対象外 */
    static final String EXCLUDED = "year_end_excluded";
    /** 警告：その年の他の給与計算に確定していないものがある */
    static final String RUNS_DRAFT = "year_end_runs_draft";
    /** 警告：その年の年末調整の規則がない */
    static final String RULES_MISSING = "year_end_rules_missing";

    static final String LINE_CODE = "YEAR_END";
    static final String LINE_NAME = "年末調整過不足";

    record Settled(PayrollCalculator.Result result, YearEndDeclaration declaration, YearEndCalculator.Result yearEnd) {}

    private final YearEndRepository declarations;
    private final PayslipRepository payslips;
    private final PayrollRunRepository runs;
    private final PriorPaymentService priorPayments;

    YearEndSettlement(
            YearEndRepository declarations,
            PayslipRepository payslips,
            PayrollRunRepository runs,
            PriorPaymentService priorPayments) {
        this.declarations = declarations;
        this.payslips = payslips;
        this.runs = runs;
        this.priorPayments = priorPayments;
    }

    Settled apply(PayrollRun run, Employee e, EmployeeSalary salary, PayrollCalculator.Result base) {
        var unchanged = new Settled(base, null, null);
        if (run.getPayDate().getMonthValue() != 12 || salary.getTaxColumn() != TaxColumn.KO) return unchanged;
        var year = run.getPayDate().getYear();
        // 規則のない年は申告を集めても計算できないので、先に「規則なし」を知らせる
        var rules = YearEndRules.of(year).orElse(null);
        if (rules == null) return new Settled(withWarnings(base, List.of(RULES_MISSING), null), null, null);
        var declaration = declarations
                .findByEmployeeIdAndYear(e.getId(), year)
                .filter(d -> d.getStatus() == YearEndDeclaration.Status.CONFIRMED)
                .orElse(null);
        if (declaration == null) return new Settled(withWarnings(base, List.of(NOT_CONFIRMED), null), null, null);

        var warnings = new ArrayList<String>();
        // 支給日がその年の他の給与明細
        var others = payslips.findByEmployeeId(e.getId()).stream()
                .filter(s -> !s.getRunId().equals(run.getId()))
                .toList();
        var otherRuns = runs.findAllById(others.stream().map(Payslip::getRunId).toList()).stream()
                .filter(r -> r.getPayDate().getYear() == year)
                .collect(Collectors.toMap(PayrollRun::getId, Function.identity()));
        var lines = new ArrayList<PayslipLine>(base.lines());
        var totalSalary = PayrollCalculator.totals(base.lines()).taxable();
        for (var s : others) {
            var r = otherRuns.get(s.getRunId());
            if (r == null) continue;
            if (r.isDraft() && !warnings.contains(RUNS_DRAFT)) warnings.add(RUNS_DRAFT);
            totalSalary = totalSalary.add(s.getTaxable());
            lines.addAll(s.getLines());
        }
        // 導入前の給与支払実績（システムを年の途中から使うとき）
        var prior = priorPayments.totals(e.getId(), year);
        totalSalary = totalSalary.add(prior.taxable());
        var social = sum(lines, l -> PayslipLine.SOCIAL.contains(l.code())).add(prior.socialInsurance());
        var withheld = sum(lines, l -> "INCOME_TAX".equals(l.code())).add(prior.incomeTax());

        var result = YearEndCalculator.calculate(
                rules,
                new YearEndCalculator.Input(
                        year,
                        yen(totalSalary) + yen(declaration.getPrevPayment()),
                        yen(social)
                                + yen(declaration.getPrevSocialInsurance())
                                + yen(declaration.getSocialInsurance())
                                + yen(declaration.getSmallBusiness()),
                        yen(withheld) + yen(declaration.getPrevTax()),
                        declaration.getSelfDisability(),
                        declaration.getWidow(),
                        declaration.isWorkingStudent(),
                        yen(declaration.getOtherIncome()),
                        new YearEndCalculator.Insurance(
                                yen(declaration.getLifeNewGeneral()),
                                yen(declaration.getLifeOldGeneral()),
                                yen(declaration.getLifeCareMedical()),
                                yen(declaration.getLifeNewPension()),
                                yen(declaration.getLifeOldPension()),
                                yen(declaration.getEarthquake()),
                                yen(declaration.getOldLongTerm())),
                        declaration.getDependents().stream()
                                .map(YearEndSettlement::dependent)
                                .toList(),
                        yen(declaration.getHousingLoanCredit())));
        PayslipLine line = null;
        if (result.excluded() != null) warnings.add(EXCLUDED);
        else if (result.difference() != 0)
            line = PayslipLine.deduction(
                    LINE_CODE,
                    LINE_NAME,
                    BigDecimal.valueOf(result.difference()).setScale(2));
        return new Settled(withWarnings(base, warnings, line), declaration, result);
    }

    private static YearEndCalculator.Dependent dependent(YearEndDependent d) {
        return new YearEndCalculator.Dependent(
                d.relation(), d.birthDate(), yen(d.income()), d.livingTogether(), d.disability());
    }

    private static PayrollCalculator.Result withWarnings(
            PayrollCalculator.Result r, List<String> extra, PayslipLine line) {
        var warnings = new ArrayList<>(r.warnings());
        warnings.addAll(extra);
        var lines = new ArrayList<>(r.lines());
        if (line != null) lines.add(line);
        return new PayrollCalculator.Result(
                r.salaryId(),
                r.currency(),
                r.workHours(),
                r.overtimeHours(),
                r.holidayHours(),
                r.absenceDays(),
                r.scheduledDays(),
                r.hourlyUnit(),
                List.copyOf(warnings),
                List.copyOf(lines));
    }

    private static BigDecimal sum(List<PayslipLine> lines, java.util.function.Predicate<PayslipLine> filter) {
        return lines.stream().filter(filter).map(PayslipLine::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** 円の金額（年末調整は JPY、小数はない） */
    private static long yen(BigDecimal amount) {
        return amount == null ? 0 : amount.setScale(0, RoundingMode.DOWN).longValueExact();
    }
}
