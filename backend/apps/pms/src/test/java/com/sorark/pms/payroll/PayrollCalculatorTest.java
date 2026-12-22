package com.sorark.pms.payroll;

import static org.assertj.core.api.Assertions.assertThat;

import com.sorark.pms.salary.EmployeeSalary;
import com.sorark.pms.salary.SalaryAllowance;
import com.sorark.pms.salary.TaxColumn;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/** 給与計算のロジック（固定残業・法定の差額・欠勤控除・社会保険の端数・介護保険の年齢） */
class PayrollCalculatorTest {

    static final Currency JPY = Currency.getInstance("JPY");

    static EmployeeSalary salary() {
        return new EmployeeSalary(
                java.util.UUID.randomUUID(),
                new EmployeeSalary.Values(
                        LocalDate.of(2026, 4, 1),
                        BigDecimal.valueOf(300_000),
                        JPY,
                        List.of(new SalaryAllowance("通勤手当", BigDecimal.valueOf(15_000), false, false)),
                        new BigDecimal("200.00"),
                        BigDecimal.valueOf(40_000),
                        false,
                        true,
                        BigDecimal.valueOf(360_000),
                        BigDecimal.valueOf(360_000),
                        true,
                        TaxColumn.KO,
                        0,
                        null));
    }

    static PayrollRate rate() {
        return new PayrollRate(new PayrollRate.Values(
                LocalDate.of(2026, 4, 1),
                new BigDecimal("9.85"),
                new BigDecimal("1.59"),
                new BigDecimal("18.3"),
                new BigDecimal("0.23"),
                new BigDecimal("0.55"),
                BigDecimal.valueOf(160),
                new BigDecimal("1.25"),
                new BigDecimal("1.35"),
                null));
    }

    static PayrollCalculator.Result calc(PayrollCalculator.Work work, LocalDate birthDate, List<BigDecimal> taxBase) {
        return PayrollCalculator.calculate(new PayrollCalculator.Input(
                YearMonth.of(2026, 11),
                salary(),
                rate(),
                birthDate,
                LocalDate.of(2020, 4, 1),
                null,
                work,
                20,
                BigDecimal.valueOf(12_000),
                amount -> {
                    taxBase.add(amount);
                    return Optional.of(BigDecimal.valueOf(7_000));
                }));
    }

    static BigDecimal line(PayrollCalculator.Result r, String code) {
        return r.lines().stream()
                .filter(l -> l.code().equals(code))
                .map(PayslipLine::amount)
                .findFirst()
                .orElse(null);
    }

    static PayrollCalculator.Work work(String total, String overtime, String holiday, int absence) {
        return new PayrollCalculator.Work(
                true,
                new BigDecimal(total),
                new BigDecimal(overtime),
                new BigDecimal(holiday),
                BigDecimal.valueOf(absence));
    }

    @Test
    void fixedOvertimeCoversHoursWithinTheLimit() {
        var taxBase = new ArrayList<BigDecimal>();
        // 総作業 205h（対象 200h を 5h 超過）、残業 10h：時間単価 300,000 ÷ 160 = 1,875
        var r = calc(work("205", "10", "0", 0), null, taxBase);
        assertThat(r.hourlyUnit()).isEqualByComparingTo("1875");
        // 超過 5h × 1,875 × 1.25 = 11,718.75 → 11,719（法定 23,437.5 は固定残業代 + 超過分を下回る）
        assertThat(line(r, "OVERTIME")).isEqualByComparingTo("11719");
        assertThat(r.warnings()).isEmpty();
        // 社会保険：360,000 × 9.85% ÷ 2 = 17,730、× 0.23% ÷ 2 = 414、× 18.3% ÷ 2 = 32,940。生年月日なし → 介護なし
        assertThat(line(r, "HEALTH")).isEqualByComparingTo("17730");
        assertThat(line(r, "CHILD")).isEqualByComparingTo("414");
        assertThat(line(r, "PENSION")).isEqualByComparingTo("32940");
        assertThat(line(r, "CARE")).isNull();
        // 雇用保険 = 総支給 366,719 × 0.55% = 2,016.95 → 2,017
        assertThat(line(r, "EMPLOYMENT")).isEqualByComparingTo("2017");
        // 課税 = 366,719 − 通勤手当 15,000 − 社会保険料等 53,101
        assertThat(taxBase).containsExactly(new BigDecimal("298618.00"));
        var totals = PayrollCalculator.totals(r.lines());
        assertThat(totals.gross()).isEqualByComparingTo("366719");
        // 控除 = 17,730 + 414 + 32,940 + 2,017 + 源泉 7,000 + 住民税 12,000
        assertThat(totals.deductions()).isEqualByComparingTo("72101");
        assertThat(totals.net()).isEqualByComparingTo("294618");
    }

    /** 管理監督者：残業・休日出勤があっても割増は支払わない（欠勤控除はする） */
    @Test
    void managerialEmployeesGetNoOvertimePay() {
        var salary = new EmployeeSalary(
                java.util.UUID.randomUUID(),
                new EmployeeSalary.Values(
                        LocalDate.of(2026, 4, 1),
                        BigDecimal.valueOf(600_000),
                        JPY,
                        List.of(),
                        null,
                        null,
                        true,
                        true,
                        BigDecimal.valueOf(620_000),
                        BigDecimal.valueOf(620_000),
                        false,
                        TaxColumn.KO,
                        0,
                        null));
        var r = PayrollCalculator.calculate(new PayrollCalculator.Input(
                YearMonth.of(2026, 11),
                salary,
                rate(),
                null,
                LocalDate.of(2020, 4, 1),
                null,
                work("200", "30", "8", 1),
                20,
                null,
                amount -> Optional.of(BigDecimal.ZERO)));
        assertThat(line(r, "OVERTIME")).isNull();
        assertThat(r.overtimeHours()).isEqualByComparingTo("30");
        assertThat(r.warnings()).isEmpty();
        // 欠勤控除 = 600,000 ÷ 20 × 1
        assertThat(line(r, "ABSENCE")).isEqualByComparingTo("-30000");
    }

    @Test
    void legalOvertimeIsToppedUpWhenFixedPayIsNotEnough() {
        // 総作業 210h（超過 10h → 23,437.5）、残業 30h（法定 70,312.5）：固定 40,000 + 23,437.5 < 70,312.5 → 差額を補填
        var r = calc(work("210", "30", "0", 0), null, new ArrayList<>());
        assertThat(line(r, "OVERTIME")).isEqualByComparingTo("30313");
        assertThat(r.warnings()).containsExactly(PayrollCalculator.LEGAL_TOPUP);
    }

    @Test
    void absenceUnapprovedWorkAndCareInsurance() {
        // 欠勤 1 日：300,000 ÷ 所定 20 日 = 15,000
        var r = calc(work("150", "0", "0", 1), LocalDate.of(1980, 5, 10), new ArrayList<>());
        assertThat(line(r, "ABSENCE")).isEqualByComparingTo("-15000");
        // 46 歳 → 介護保険 360,000 × 1.59% ÷ 2 = 2,862
        assertThat(line(r, "CARE")).isEqualByComparingTo("2862");
        // 未承認の作業表は時間 0 として計算
        var unapproved = calc(
                new PayrollCalculator.Work(
                        false, new BigDecimal("230"), new BigDecimal("40"), BigDecimal.ZERO, BigDecimal.ZERO),
                null,
                new ArrayList<>());
        assertThat(unapproved.warnings()).contains(PayrollCalculator.WORKTIME_NOT_APPROVED);
        assertThat(line(unapproved, "OVERTIME")).isNull();
    }

    @Test
    void ageBoundaries() {
        // 40 歳の誕生日の前日の属する月から介護保険（1986-12-01 生まれ → 前日 2026-11-30 → 2026-11 から）
        assertThat(PayrollCalculator.careApplies(LocalDate.of(1986, 12, 1), YearMonth.of(2026, 11)))
                .isTrue();
        assertThat(PayrollCalculator.careApplies(LocalDate.of(1986, 12, 2), YearMonth.of(2026, 11)))
                .isFalse();
        // 65 歳に達した月から介護保険（第 2 号）なし
        assertThat(PayrollCalculator.careApplies(LocalDate.of(1961, 11, 15), YearMonth.of(2026, 11)))
                .isFalse();
        // 50 銭以下切り捨て・50 銭超切り上げ
        assertThat(PayrollCalculator.half(BigDecimal.valueOf(101), BigDecimal.ONE, JPY))
                .isEqualByComparingTo("1"); // 0.505 → 1
        assertThat(PayrollCalculator.half(BigDecimal.valueOf(100), BigDecimal.ONE, JPY))
                .isEqualByComparingTo("0"); // 0.5 → 0
    }
}
