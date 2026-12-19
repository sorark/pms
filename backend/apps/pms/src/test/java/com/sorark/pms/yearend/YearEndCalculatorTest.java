package com.sorark.pms.yearend;

import static org.assertj.core.api.Assertions.assertThat;

import com.sorark.pms.yearend.YearEndCalculator.Dependent;
import com.sorark.pms.yearend.YearEndCalculator.Input;
import com.sorark.pms.yearend.YearEndCalculator.Insurance;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;

class YearEndCalculatorTest {

    private static final YearEndRules R8 = YearEndRules.of(2026).orElseThrow();
    private static final Insurance NO_INSURANCE = new Insurance(0, 0, 0, 0, 0, 0, 0);

    /** 国税庁「令和 8 年分 年末調整のしかた」57〜59 ページの設例 */
    @Test
    void ntaExample() {
        var result = YearEndCalculator.calculate(
                R8,
                new Input(
                        2026,
                        8_970_000,
                        1_386_102,
                        156_670,
                        Disability.NONE,
                        WidowStatus.NONE,
                        false,
                        0,
                        new Insurance(80_000, 35_000, 80_000, 30_000, 90_000, 42_000, 14_800),
                        List.of(
                                // 配偶者（所得 50 万円）→ 配偶者控除 38 万円
                                dep(DependentRelation.SPOUSE, LocalDate.of(1981, 5, 1), 500_000, Disability.NONE),
                                // 特定親族（20 歳・所得 97 万円）→ 特定親族特別控除 41 万円
                                dep(DependentRelation.CHILD, LocalDate.of(2006, 4, 1), 970_000, Disability.NONE),
                                // 一般の控除対象扶養親族（17 歳）・一般の障害者
                                dep(DependentRelation.CHILD, LocalDate.of(2009, 6, 1), 0, Disability.GENERAL),
                                // 特定扶養親族（21 歳）
                                dep(DependentRelation.CHILD, LocalDate.of(2005, 6, 1), 0, Disability.NONE),
                                // 同居老親等（75 歳・同居の親）
                                dep(DependentRelation.PARENT, LocalDate.of(1951, 3, 1), 0, Disability.NONE)),
                        76_500));

        assertThat(result.excluded()).isNull();
        assertThat(result.salaryIncome()).isEqualTo(7_020_000);
        assertThat(result.incomeAdjustment()).isEqualTo(47_000);
        assertThat(result.adjustedIncome()).isEqualTo(6_973_000);
        assertThat(result.lifeInsurance()).isEqualTo(120_000);
        assertThat(result.earthquakeInsurance()).isEqualTo(50_000);
        assertThat(result.spouse()).isEqualTo(380_000);
        assertThat(result.specificRelative()).isEqualTo(410_000);
        assertThat(result.dependent() + result.disability() + result.widow() + result.workingStudent())
                .isEqualTo(1_860_000);
        assertThat(result.basic()).isEqualTo(620_000);
        assertThat(result.deductionTotal()).isEqualTo(4_826_102);
        assertThat(result.taxableIncome()).isEqualTo(2_146_000);
        assertThat(result.computedTax()).isEqualTo(117_100);
        assertThat(result.incomeTax()).isEqualTo(40_600);
        assertThat(result.annualTax()).isEqualTo(41_400);
        assertThat(result.difference()).isEqualTo(-115_270);
    }

    /** 給与所得控除後の給与等の金額：表の行・設例の値 */
    @Test
    void salaryIncome() {
        assertThat(R8.salaryIncome(740_999)).isZero();
        assertThat(R8.salaryIncome(741_000)).isEqualTo(1_000);
        assertThat(R8.salaryIncome(2_190_999)).isEqualTo(1_450_999);
        assertThat(R8.salaryIncome(2_191_500)).isEqualTo(1_451_000);
        assertThat(R8.salaryIncome(2_199_999)).isEqualTo(1_456_000);
        assertThat(R8.salaryIncome(2_200_000)).isEqualTo(1_460_000);
        assertThat(R8.salaryIncome(2_587_999)).isEqualTo(1_728_800);
        assertThat(R8.salaryIncome(3_600_000)).isEqualTo(2_440_000);
        assertThat(R8.salaryIncome(7_654_321)).isEqualTo(5_788_888);
        assertThat(R8.salaryIncome(20_000_000)).isEqualTo(18_050_000);
    }

    @Test
    void basicAndTables() {
        assertThat(R8.basic(4_890_000)).isEqualTo(1_040_000);
        assertThat(R8.basic(4_890_001)).isEqualTo(670_000);
        assertThat(R8.basic(25_000_001)).isZero();
        assertThat(R8.spouse(9_200_000, 1_000_000, false)).isEqualTo(240_000);
        assertThat(R8.spouse(10_000_001, 0, false)).isZero();
        assertThat(R8.spouse(5_000_000, 620_000, true)).isEqualTo(480_000);
        assertThat(R8.spouse(5_000_000, 1_330_001, false)).isZero();
        assertThat(R8.specificRelative(620_000)).isZero();
        assertThat(R8.specificRelative(1_230_000)).isEqualTo(30_000);
        assertThat(R8.tax(1_950_000)).isEqualTo(97_500);
        assertThat(R8.tax(18_050_000)).isEqualTo(4_424_000);
        // 1 円未満は切り上げ
        assertThat(R8.lifeNew(30_001)).isEqualTo(25_001);
        assertThat(R8.lifeOld(100_001)).isEqualTo(50_000);
        assertThat(R8.withReconstruction(40_600)).isEqualTo(41_400);
    }

    /** 年齢は 12 月 31 日現在、誕生日の前日に年をとる（1 月 1 日生まれは前年の 12 月 31 日に年をとる） */
    @Test
    void age() {
        var end = LocalDate.of(2026, 12, 31);
        assertThat(YearEndCalculator.age(LocalDate.of(2008, 1, 1), end)).isEqualTo(19);
        assertThat(YearEndCalculator.age(LocalDate.of(2008, 1, 2), end)).isEqualTo(18);
        assertThat(YearEndCalculator.age(LocalDate.of(2004, 1, 1), end)).isEqualTo(23);
        assertThat(YearEndCalculator.age(LocalDate.of(2011, 1, 1), end)).isEqualTo(16);
    }

    /** 16 歳未満は扶養控除なし（障害者控除はある）、扶養親族の所得が上限を超えると対象外、ひとり親・勤労学生は本人の所得で判定 */
    @Test
    void eligibility() {
        var result = YearEndCalculator.calculate(
                R8,
                new Input(
                        2026,
                        3_000_000,
                        400_000,
                        60_000,
                        Disability.NONE,
                        WidowStatus.SINGLE_PARENT,
                        true,
                        0,
                        NO_INSURANCE,
                        List.of(
                                dep(DependentRelation.CHILD, LocalDate.of(2015, 1, 1), 0, Disability.SPECIAL),
                                dep(DependentRelation.OTHER, LocalDate.of(1980, 1, 1), 700_000, Disability.NONE)),
                        0));
        assertThat(result.dependent()).isZero();
        // 特別障害者の扶養親族 → 所得金額調整控除の対象だが給与が 850 万円以下なので 0
        assertThat(result.disability()).isEqualTo(400_000);
        assertThat(result.incomeAdjustment()).isZero();
        assertThat(result.widow()).isEqualTo(350_000);
        // 合計所得 202 万円 > 89 万円 → 勤労学生にならない
        assertThat(result.workingStudent()).isZero();
        assertThat(result.basic()).isEqualTo(1_040_000);
    }

    /** 住宅借入金等特別控除が算出税額を超えると年調所得税額は 0（超える部分は切り捨て）、全額還付 */
    @Test
    void housingCreditExceedsTax() {
        var result = YearEndCalculator.calculate(
                R8,
                new Input(
                        2026,
                        4_000_000,
                        600_000,
                        80_000,
                        Disability.NONE,
                        WidowStatus.NONE,
                        false,
                        0,
                        NO_INSURANCE,
                        List.of(),
                        300_000));
        assertThat(result.housingLoanCredit()).isEqualTo(result.computedTax());
        assertThat(result.annualTax()).isZero();
        assertThat(result.difference()).isEqualTo(-80_000);
    }

    @Test
    void salaryOverLimit() {
        var result = YearEndCalculator.calculate(
                R8,
                new Input(
                        2026,
                        20_000_001,
                        0,
                        1_000_000,
                        Disability.NONE,
                        WidowStatus.NONE,
                        false,
                        0,
                        NO_INSURANCE,
                        List.of(),
                        0));
        assertThat(result.excluded()).isEqualTo(YearEndCalculator.Excluded.SALARY_OVER_LIMIT);
        assertThat(result.difference()).isZero();
        assertThat(YearEndRules.of(2025)).isEmpty();
    }

    private static Dependent dep(DependentRelation relation, LocalDate birthDate, long income, Disability d) {
        return new Dependent(relation, birthDate, income, true, d);
    }
}
