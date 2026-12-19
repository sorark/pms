package com.sorark.pms.yearend;

import java.util.Optional;

/**
 * 年末調整の控除額・税率（年分ごと）。金額は円。
 *
 * <p>令和 8・9 年分（2026・2027 年）は国税庁「令和 8 年分 年末調整のしかた」による：基礎控除の引上げ（合計所得 489 万円以下 104 万円等）、給与所得控除の最低保障額 74
 * 万円、扶養親族等の所得要件 62 万円、23 歳未満の扶養親族がいる場合の一般生命保険料控除の特例。税制改正で変わる年は、その年の規則を追加する（ない年は年末調整を計算しない）
 */
public final class YearEndRules {

    /** 年末調整の対象となる給与の上限（超えると年末調整しない） */
    public final long maxSalary = 20_000_000;
    /** 速算表の上限（課税給与所得金額が超えると年末調整しない） */
    public final long maxTaxableIncome = 18_050_000;

    /** 扶養親族・同一生計配偶者の合計所得金額の上限 */
    public final long dependentIncomeLimit = 620_000;
    /** 配偶者特別控除の対象となる配偶者の合計所得金額の上限 */
    public final long spouseSpecialIncomeLimit = 1_330_000;
    /** 特定親族特別控除の対象となる合計所得金額の上限 */
    public final long specificRelativeIncomeLimit = 1_230_000;
    /** 勤労学生の合計所得金額の上限 */
    public final long studentIncomeLimit = 890_000;
    /** 寡婦・ひとり親の本人の合計所得金額の上限 */
    public final long widowIncomeLimit = 5_000_000;
    /** 配偶者控除・配偶者特別控除を受けられる本人の合計所得金額の上限 */
    public final long spouseSelfIncomeLimit = 10_000_000;

    public final long dependentGeneral = 380_000;
    public final long dependentSpecific = 630_000;
    public final long dependentElderly = 480_000;
    public final long dependentElderlyCohabiting = 580_000;
    public final long disabilityGeneral = 270_000;
    public final long disabilitySpecial = 400_000;
    public final long disabilitySpecialCohabiting = 750_000;
    public final long widow = 270_000;
    public final long singleParent = 350_000;
    public final long workingStudent = 270_000;

    /** 生命保険料控除の合計の上限 */
    public final long lifeTotalLimit = 120_000;
    /** 23 歳未満の扶養親族がいる場合の一般生命保険料（新旧合計）の上限 */
    public final long lifeGeneralLimitWithYoung = 60_000;
    /** 新旧の両方がある場合の上限 */
    public final long lifeCombinedLimit = 40_000;
    /** 地震保険料控除の上限 */
    public final long earthquakeLimit = 50_000;

    /** 所得金額調整控除（子ども・特別障害者等）：給与の総額がこれを超えると対象 */
    public final long incomeAdjustmentThreshold = 8_500_000;

    public final long incomeAdjustmentSalaryCap = 10_000_000;

    private YearEndRules() {}

    private static final YearEndRules R8 = new YearEndRules();

    /** その年分の規則（対応していない年は空） */
    public static Optional<YearEndRules> of(int year) {
        return year == 2026 || year == 2027 ? Optional.of(R8) : Optional.empty();
    }

    /** 給与所得控除後の給与等の金額（「年末調整等のための給与所得控除後の給与等の金額の表」と同じ結果） */
    public long salaryIncome(long salary) {
        if (salary < 741_000) return 0;
        if (salary < 2_191_000) return salary - 740_000;
        if (salary < 2_193_000) return 1_451_000;
        if (salary < 2_196_000) return 1_453_000;
        if (salary < 2_200_000) return 1_456_000;
        if (salary < 6_600_000) {
            // 表は 4,000 円刻み：区分の下限で計算する
            var a = salary / 4_000 * 4_000;
            return salary < 3_600_000 ? a * 7 / 10 - 80_000 : a * 8 / 10 - 440_000;
        }
        // 1 円未満切り捨て
        if (salary < 8_500_000) return salary * 9 / 10 - 1_100_000;
        return salary - 1_950_000;
    }

    /** 基礎控除額 */
    public long basic(long totalIncome) {
        if (totalIncome <= 4_890_000) return 1_040_000;
        if (totalIncome <= 6_550_000) return 670_000;
        if (totalIncome <= 23_500_000) return 620_000;
        if (totalIncome <= 24_000_000) return 480_000;
        if (totalIncome <= 24_500_000) return 320_000;
        if (totalIncome <= 25_000_000) return 160_000;
        return 0;
    }

    private static final long[] SPOUSE_SPECIAL_UPPER = {
        950_000, 1_000_000, 1_050_000, 1_100_000, 1_150_000, 1_200_000, 1_250_000, 1_300_000, 1_330_000
    };
    private static final long[][] SPOUSE_SPECIAL_AMOUNT = {
        {380_000, 260_000, 130_000},
        {360_000, 240_000, 120_000},
        {310_000, 210_000, 110_000},
        {260_000, 180_000, 90_000},
        {210_000, 140_000, 70_000},
        {160_000, 110_000, 60_000},
        {110_000, 80_000, 40_000},
        {60_000, 40_000, 20_000},
        {30_000, 20_000, 10_000}
    };

    /** 配偶者控除額・配偶者特別控除額（本人の合計所得金額 1,000 万円超は 0）。elderly は 70 歳以上の配偶者 */
    public long spouse(long selfIncome, long spouseIncome, boolean elderly) {
        int col;
        if (selfIncome <= 9_000_000) col = 0;
        else if (selfIncome <= 9_500_000) col = 1;
        else if (selfIncome <= spouseSelfIncomeLimit) col = 2;
        else return 0;
        if (spouseIncome <= dependentIncomeLimit)
            return elderly ? new long[] {480_000, 320_000, 160_000}[col] : new long[] {380_000, 260_000, 130_000}[col];
        for (int i = 0; i < SPOUSE_SPECIAL_UPPER.length; i++)
            if (spouseIncome <= SPOUSE_SPECIAL_UPPER[i]) return SPOUSE_SPECIAL_AMOUNT[i][col];
        return 0;
    }

    private static final long[] SPECIFIC_UPPER = {
        850_000, 900_000, 950_000, 1_000_000, 1_050_000, 1_100_000, 1_150_000, 1_200_000, 1_230_000
    };
    private static final long[] SPECIFIC_AMOUNT = {
        630_000, 610_000, 510_000, 410_000, 310_000, 210_000, 110_000, 60_000, 30_000
    };

    /** 特定親族特別控除額（19 歳以上 23 歳未満で合計所得金額 62 万円超 123 万円以下） */
    public long specificRelative(long income) {
        if (income <= dependentIncomeLimit) return 0;
        for (int i = 0; i < SPECIFIC_UPPER.length; i++) if (income <= SPECIFIC_UPPER[i]) return SPECIFIC_AMOUNT[i];
        return 0;
    }

    /** 新生命保険料・介護医療保険料・新個人年金保険料（計算式Ⅰ） */
    public long lifeNew(long paid) {
        if (paid <= 20_000) return paid;
        if (paid <= 40_000) return ceilDiv(paid, 2) + 10_000;
        if (paid <= 80_000) return ceilDiv(paid, 4) + 20_000;
        return 40_000;
    }

    /** 23 歳未満の扶養親族がいる場合の新生命保険料（計算式Ⅱ） */
    public long lifeNewWithYoung(long paid) {
        if (paid <= 30_000) return paid;
        if (paid <= 60_000) return ceilDiv(paid, 2) + 15_000;
        if (paid <= 120_000) return ceilDiv(paid, 4) + 30_000;
        return 60_000;
    }

    /** 旧生命保険料・旧個人年金保険料（計算式Ⅲ） */
    public long lifeOld(long paid) {
        if (paid <= 25_000) return paid;
        if (paid <= 50_000) return ceilDiv(paid, 2) + 12_500;
        if (paid <= 100_000) return ceilDiv(paid, 4) + 25_000;
        return 50_000;
    }

    /** 旧長期損害保険料 */
    public long oldLongTerm(long paid) {
        if (paid <= 10_000) return paid;
        if (paid <= 20_000) return ceilDiv(paid, 2) + 5_000;
        return 15_000;
    }

    /** 所得金額調整控除額（子ども・特別障害者等）：（給与の総額（最高 1,000 万円）− 850 万円）× 10%、1 円未満切り上げ */
    public long incomeAdjustment(long salary) {
        if (salary <= incomeAdjustmentThreshold) return 0;
        return ceilDiv(Math.min(salary, incomeAdjustmentSalaryCap) - incomeAdjustmentThreshold, 10);
    }

    private static final long[] TAX_UPPER = {1_950_000, 3_300_000, 6_950_000, 9_000_000, 18_000_000, 18_050_000};
    private static final long[] TAX_RATE = {5, 10, 20, 23, 33, 40};
    private static final long[] TAX_DEDUCT = {0, 97_500, 427_500, 636_000, 1_536_000, 2_796_000};

    /** 算出所得税額（速算表。課税給与所得金額は 1,000 円未満切り捨て済み） */
    public long tax(long taxableIncome) {
        for (int i = 0; i < TAX_UPPER.length; i++)
            if (taxableIncome <= TAX_UPPER[i]) return taxableIncome * TAX_RATE[i] / 100 - TAX_DEDUCT[i];
        throw new IllegalArgumentException("taxable income over the table: " + taxableIncome);
    }

    /** 年調年税額 = 年調所得税額 × 102.1%（復興特別所得税を含む）、100 円未満切り捨て */
    public long withReconstruction(long incomeTax) {
        return incomeTax * 1021 / 1000 / 100 * 100;
    }

    private static long ceilDiv(long a, long b) {
        return Math.ceilDiv(a, b);
    }
}
