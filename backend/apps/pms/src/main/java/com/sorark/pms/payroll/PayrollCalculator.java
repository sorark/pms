package com.sorark.pms.payroll;

import com.sorark.pms.salary.EmployeeSalary;
import com.sorark.raku.core.money.Money;
import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;

/**
 * 給与の計算（データベースに依存しない）。
 *
 * <ul>
 *   <li>時間単価 =（基本給 + 割増の基礎に含める手当）÷ 月平均所定労働時間
 *   <li>残業代：固定残業ありは、月の総作業時間が対象時間を超えた分 × 時間単価 × 残業の割増率。作業表の残業・休日出勤で計算した法定の割増賃金が「固定残業代 +
 *       超過分」を上回るときは差額も支払う（警告 LEGAL_TOPUP）。固定残業なしは 残業時間 × 単価 × 残業の割増率 + 休日出勤 × 単価 × 休日の割増率
 *   <li>管理監督者（給与マスタの managerial）は残業代・休日出勤の割増なし（作業時間は明細に表示する）
 *   <li>欠勤控除 =（基本給 + 割増の基礎に含める手当）÷ 所定労働日数 × 欠勤日数
 *   <li>社会保険料（被保険者負担）= 標準報酬月額 × 料率 ÷ 2、雇用保険料 = 総支給 × 料率（いずれも 50 銭以下切り捨て・50 銭超切り上げ）。
 *       介護保険は 40 歳以上 65 歳未満、厚生年金は 70 歳未満（誕生日の前日の属する月で判定）
 *   <li>源泉所得税 = 税額表（課税支給 − 社会保険料等）。住民税は支給月の額
 *   <li>端数：時間・単価からの金額は 1 円未満四捨五入
 * </ul>
 */
public final class PayrollCalculator {

    private PayrollCalculator() {}

    /** 作業表の集計（承認済みでなければ時間は 0 として計算し、警告を付ける） */
    public record Work(
            boolean approved,
            BigDecimal totalHours,
            BigDecimal overtimeHours,
            BigDecimal holidayHours,
            BigDecimal absenceDays) {

        public static Work none() {
            return new Work(false, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO);
        }
    }

    public record Input(
            YearMonth month,
            EmployeeSalary salary,
            PayrollRate rate,
            LocalDate birthDate,
            LocalDate hireDate,
            LocalDate retireDate,
            Work work,
            int scheduledDays,
            /** 支給月の住民税（未登録は null） */
            BigDecimal residentTax,
            /** 社会保険料等控除後の金額 → 源泉所得税（税額表がなければ空） */
            Function<BigDecimal, Optional<BigDecimal>> incomeTax) {}

    public record Result(
            UUID salaryId,
            Currency currency,
            BigDecimal workHours,
            BigDecimal overtimeHours,
            BigDecimal holidayHours,
            BigDecimal absenceDays,
            int scheduledDays,
            BigDecimal hourlyUnit,
            List<String> warnings,
            List<PayslipLine> lines) {}

    public record Totals(BigDecimal gross, BigDecimal taxable, BigDecimal deductions, BigDecimal net) {}

    /** 警告のコード */
    public static final String WORKTIME_NOT_APPROVED = "worktime_not_approved";

    public static final String TAX_TABLE_MISSING = "tax_table_missing";
    public static final String LEGAL_TOPUP = "legal_topup";
    public static final String MID_MONTH = "mid_month";

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);
    private static final BigDecimal TWO = BigDecimal.valueOf(2);

    public static Result calculate(Input in) {
        var s = in.salary();
        var r = in.rate();
        var c = s.getCurrency();
        var warnings = new ArrayList<String>();
        var work = in.work();
        if (!work.approved()) {
            warnings.add(WORKTIME_NOT_APPROVED);
            work = Work.none();
        }
        var first = in.month().atDay(1);
        var last = in.month().atEndOfMonth();
        if ((in.hireDate() != null && in.hireDate().isAfter(first))
                || (in.retireDate() != null && in.retireDate().isBefore(last))) warnings.add(MID_MONTH);

        var lines = new ArrayList<PayslipLine>();
        // 支給
        lines.add(PayslipLine.earning("BASE", "基本給", s.getBaseSalary(), true));
        var base = s.getBaseSalary();
        for (var a : s.getAllowances()) {
            lines.add(PayslipLine.earning("ALLOWANCE", a.name(), a.amount(), a.taxable()));
            if (a.overtimeBase()) base = base.add(a.amount());
        }
        var unit = base.divide(r.getMonthlyHours(), MathContext.DECIMAL64);
        BigDecimal overtimePay;
        var legal = work.overtimeHours()
                .multiply(unit)
                .multiply(r.getOvertimePremium())
                .add(work.holidayHours().multiply(unit).multiply(r.getHolidayPremium()));
        if (s.isManagerial()) {
            // 管理監督者：労働時間・休日の規定が適用されないので、残業・休日出勤の割増はない
            overtimePay = BigDecimal.ZERO;
        } else if (s.getFixedOvertimePay() != null) {
            lines.add(PayslipLine.earning("FIXED_OVERTIME", "固定残業代", s.getFixedOvertimePay(), true));
            var excess = work.totalHours().subtract(s.getIncludedHours()).max(BigDecimal.ZERO);
            overtimePay = excess.multiply(unit).multiply(r.getOvertimePremium());
            var shortfall = legal.subtract(s.getFixedOvertimePay()).subtract(overtimePay);
            if (round(shortfall, c, RoundingMode.HALF_UP).signum() > 0) {
                overtimePay = overtimePay.add(shortfall);
                warnings.add(LEGAL_TOPUP);
            }
        } else {
            overtimePay = legal;
        }
        overtimePay = round(overtimePay, c, RoundingMode.HALF_UP);
        if (overtimePay.signum() > 0) lines.add(PayslipLine.earning("OVERTIME", "残業手当", overtimePay, true));
        if (work.absenceDays().signum() > 0 && in.scheduledDays() > 0) {
            var deduction = round(
                    base.multiply(work.absenceDays())
                            .divide(BigDecimal.valueOf(in.scheduledDays()), MathContext.DECIMAL64),
                    c,
                    RoundingMode.HALF_UP);
            lines.add(PayslipLine.earning("ABSENCE", "欠勤控除", deduction.negate(), true));
        }
        var gross = sum(lines.stream().map(PayslipLine::amount).toList());

        // 控除：社会保険・雇用保険
        if (s.isSocialInsurance()) {
            lines.add(PayslipLine.deduction("HEALTH", "健康保険", half(s.getHealthStandard(), r.getHealthRate(), c)));
            if (careApplies(in.birthDate(), in.month()))
                lines.add(PayslipLine.deduction("CARE", "介護保険", half(s.getHealthStandard(), r.getCareRate(), c)));
            if (r.getChildRate().signum() > 0)
                lines.add(
                        PayslipLine.deduction("CHILD", "子ども・子育て支援金", half(s.getHealthStandard(), r.getChildRate(), c)));
            if (!reached(in.birthDate(), 70, in.month()))
                lines.add(
                        PayslipLine.deduction("PENSION", "厚生年金", half(s.getPensionStandard(), r.getPensionRate(), c)));
        }
        if (s.isEmploymentInsurance())
            lines.add(PayslipLine.deduction(
                    "EMPLOYMENT",
                    "雇用保険",
                    round(
                            gross.multiply(r.getEmploymentRate()).divide(HUNDRED, MathContext.DECIMAL64),
                            c,
                            RoundingMode.HALF_DOWN)));

        // 源泉所得税（課税支給 − 社会保険料等）
        var social = sum(lines.stream()
                .filter(l -> PayslipLine.SOCIAL.contains(l.code()))
                .map(PayslipLine::amount)
                .toList());
        var taxable = sum(lines.stream()
                .filter(l -> l.kind() == PayslipLine.Kind.EARNING && l.taxable())
                .map(PayslipLine::amount)
                .toList());
        var tax = in.incomeTax().apply(taxable.subtract(social).max(BigDecimal.ZERO));
        if (tax.isEmpty()) warnings.add(TAX_TABLE_MISSING);
        lines.add(PayslipLine.deduction("INCOME_TAX", "源泉所得税", Money.scaled(tax.orElse(BigDecimal.ZERO), c)));
        if (in.residentTax() != null && in.residentTax().signum() > 0)
            lines.add(PayslipLine.deduction("RESIDENT_TAX", "住民税", Money.scaled(in.residentTax(), c)));

        return new Result(
                s.getId(),
                c,
                work.totalHours().setScale(2, RoundingMode.HALF_UP),
                work.overtimeHours().setScale(2, RoundingMode.HALF_UP),
                work.holidayHours().setScale(2, RoundingMode.HALF_UP),
                work.absenceDays().setScale(1, RoundingMode.HALF_UP),
                in.scheduledDays(),
                unit.setScale(2, RoundingMode.HALF_UP),
                List.copyOf(warnings),
                lines.stream().map(l -> scaled(l, c)).toList());
    }

    /** 支給合計・課税支給・控除合計・差引支給額 */
    public static Totals totals(List<PayslipLine> lines) {
        var gross = BigDecimal.ZERO;
        var taxable = BigDecimal.ZERO;
        var deductions = BigDecimal.ZERO;
        for (var l : lines) {
            if (l.kind() == PayslipLine.Kind.EARNING) {
                gross = gross.add(l.amount());
                if (l.taxable()) taxable = taxable.add(l.amount());
            } else {
                deductions = deductions.add(l.amount());
            }
        }
        return new Totals(gross, taxable, deductions, gross.subtract(deductions));
    }

    /** 被保険者負担 = 標準報酬月額 × 料率 ÷ 2（50 銭以下切り捨て、50 銭超切り上げ） */
    static BigDecimal half(BigDecimal standard, BigDecimal rate, Currency c) {
        var amount =
                standard.multiply(rate).divide(HUNDRED, MathContext.DECIMAL64).divide(TWO, MathContext.DECIMAL64);
        return round(amount, c, RoundingMode.HALF_DOWN);
    }

    /** 介護保険の第 2 号被保険者（40 歳以上 65 歳未満）か */
    static boolean careApplies(LocalDate birthDate, YearMonth month) {
        return reached(birthDate, 40, month) && !reached(birthDate, 65, month);
    }

    /** その月に age 歳に達しているか（誕生日の前日の属する月から） */
    static boolean reached(LocalDate birthDate, int age, YearMonth month) {
        if (birthDate == null) return false;
        return !YearMonth.from(birthDate.plusYears(age).minusDays(1)).isAfter(month);
    }

    private static BigDecimal round(BigDecimal amount, Currency c, RoundingMode mode) {
        return amount.setScale(Money.digits(c), mode);
    }

    private static PayslipLine scaled(PayslipLine l, Currency c) {
        return new PayslipLine(
                l.kind(), l.code(), l.name(), l.amount().setScale(2, RoundingMode.UNNECESSARY), l.taxable());
    }

    private static BigDecimal sum(List<BigDecimal> values) {
        return values.stream().reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
