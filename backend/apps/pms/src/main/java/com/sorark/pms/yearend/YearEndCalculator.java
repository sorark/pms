package com.sorark.pms.yearend;

import java.time.LocalDate;
import java.time.Period;
import java.util.List;

/**
 * 年末調整の年税額の計算（データベースに依存しない）。金額は円。
 *
 * <p>流れ（国税庁「年末調整のしかた」の源泉徴収簿と同じ）：給与の総額 → 給与所得控除後の給与等の金額 → 所得金額調整控除 → 所得控除（社会保険料等・生命保険料・地震保険料・配偶者（特別）・特定親族特別・扶養と障害者等・基礎）→
 * 課税給与所得金額（1,000 円未満切り捨て）→ 算出所得税額 → 住宅借入金等特別控除 → 年調年税額（× 102.1%、100 円未満切り捨て）→ 徴収済みの税額との過不足。
 *
 * <p>年齢は 12 月 31 日現在（誕生日の前日に年をとる）。合計所得金額 = 給与所得（調整控除後）+ 給与以外の所得の見積額。国外居住の親族の年齢による要件（30〜69 歳の留学・送金等）は申告の内容を信じて区別しない
 */
public final class YearEndCalculator {

    private YearEndCalculator() {}

    public record Insurance(
            long lifeNewGeneral,
            long lifeOldGeneral,
            long lifeCareMedical,
            long lifeNewPension,
            long lifeOldPension,
            long earthquake,
            long oldLongTerm) {}

    public record Dependent(
            DependentRelation relation,
            LocalDate birthDate,
            long income,
            boolean livingTogether,
            Disability disability) {}

    public record Input(
            int year,
            /** 本年の給与の総額（前職分を含む） */
            long salary,
            /** 給与から差し引いた社会保険料等（前職分を含む）+ 申告による社会保険料 + 小規模企業共済等掛金 */
            long socialInsurance,
            /** 本年の徴収税額の合計（前職分を含む） */
            long withheldTax,
            Disability selfDisability,
            WidowStatus widow,
            boolean workingStudent,
            long otherIncome,
            Insurance insurance,
            List<Dependent> dependents,
            long housingLoanCredit) {}

    /** 年末調整しない理由 */
    public enum Excluded {
        /** 給与の総額が 2,000 万円超 */
        SALARY_OVER_LIMIT,
        /** 課税給与所得金額が速算表の上限超 */
        TAXABLE_OVER_LIMIT
    }

    public record Result(
            Excluded excluded,
            long salary,
            long salaryIncome,
            long incomeAdjustment,
            /** 給与所得控除後の給与等の金額（調整控除後） */
            long adjustedIncome,
            long totalIncome,
            long socialInsurance,
            long lifeInsurance,
            long earthquakeInsurance,
            long spouse,
            long specificRelative,
            /** 扶養控除額 */
            long dependent,
            /** 障害者控除額（本人・同一生計配偶者・扶養親族） */
            long disability,
            /** 寡婦控除・ひとり親控除 */
            long widow,
            long workingStudent,
            long basic,
            long deductionTotal,
            long taxableIncome,
            long computedTax,
            /** 控除した住宅借入金等特別控除額（算出税額を超える部分は切り捨て） */
            long housingLoanCredit,
            long incomeTax,
            /** 年調年税額（復興特別所得税を含む） */
            long annualTax,
            long withheldTax,
            /** 過不足額：正は不足（徴収）、負は超過（還付） */
            long difference) {}

    public static Result calculate(YearEndRules rules, Input in) {
        if (in.salary() > rules.maxSalary) return excluded(Excluded.SALARY_OVER_LIMIT, in);
        var yearEnd = LocalDate.of(in.year(), 12, 31);
        var deps = in.dependents();

        var salaryIncome = rules.salaryIncome(in.salary());
        // 扶養親族（配偶者以外で所得が上限以下）と同一生計配偶者
        var spouse = deps.stream()
                .filter(d -> d.relation() == DependentRelation.SPOUSE)
                .findFirst()
                .orElse(null);
        var relatives = deps.stream()
                .filter(d -> d.relation() != DependentRelation.SPOUSE)
                .toList();
        var family = relatives.stream()
                .filter(d -> d.income() <= rules.dependentIncomeLimit)
                .toList();
        // 同一生計配偶者の障害者区分（同一生計配偶者でなければ NONE）
        var spouseDisability =
                spouse != null && spouse.income() <= rules.dependentIncomeLimit ? spouse.disability() : Disability.NONE;

        // 所得金額調整控除：本人が特別障害者、23 歳未満の扶養親族、特別障害者の同一生計配偶者・扶養親族
        var young = family.stream().anyMatch(d -> age(d.birthDate(), yearEnd) < 23);
        var special = isSpecial(in.selfDisability())
                || isSpecial(spouseDisability)
                || family.stream().anyMatch(d -> isSpecial(d.disability()));
        var adjustment = young || special ? Math.min(rules.incomeAdjustment(in.salary()), salaryIncome) : 0;
        var adjusted = salaryIncome - adjustment;
        var totalIncome = adjusted + in.otherIncome();

        // 生命保険料・地震保険料
        var ins = in.insurance();
        var general = life(
                young && ins.lifeNewGeneral() > 0
                        ? rules.lifeNewWithYoung(ins.lifeNewGeneral())
                        : rules.lifeNew(ins.lifeNewGeneral()),
                rules.lifeOld(ins.lifeOldGeneral()),
                young && ins.lifeNewGeneral() > 0 ? rules.lifeGeneralLimitWithYoung : rules.lifeCombinedLimit);
        var pension =
                life(rules.lifeNew(ins.lifeNewPension()), rules.lifeOld(ins.lifeOldPension()), rules.lifeCombinedLimit);
        var lifeTotal = Math.min(general + rules.lifeNew(ins.lifeCareMedical()) + pension, rules.lifeTotalLimit);
        var earthquake = Math.min(
                Math.min(ins.earthquake(), rules.earthquakeLimit) + rules.oldLongTerm(ins.oldLongTerm()),
                rules.earthquakeLimit);

        // 配偶者（特別）控除
        var spouseDeduction =
                spouse == null ? 0 : rules.spouse(totalIncome, spouse.income(), age(spouse.birthDate(), yearEnd) >= 70);

        // 扶養控除・特定親族特別控除
        long dependent = 0;
        long specific = 0;
        for (var d : relatives) {
            var age = age(d.birthDate(), yearEnd);
            if (d.income() <= rules.dependentIncomeLimit) {
                if (age < 16) continue;
                if (age >= 19 && age < 23) dependent += rules.dependentSpecific;
                else if (age >= 70)
                    dependent += d.relation() == DependentRelation.PARENT && d.livingTogether()
                            ? rules.dependentElderlyCohabiting
                            : rules.dependentElderly;
                else dependent += rules.dependentGeneral;
            } else if (age >= 19 && age < 23) {
                specific += rules.specificRelative(d.income());
            }
        }

        // 障害者控除（本人・同一生計配偶者・扶養親族（16 歳未満を含む））
        var disability = disability(rules, in.selfDisability());
        for (var d : family) disability += disability(rules, d.disability());
        disability += disability(rules, spouseDisability);

        var widow = totalIncome > rules.widowIncomeLimit
                ? 0
                : switch (in.widow()) {
                    case NONE -> 0L;
                    case WIDOW -> rules.widow;
                    case SINGLE_PARENT -> rules.singleParent;
                };
        var student = in.workingStudent() && totalIncome <= rules.studentIncomeLimit ? rules.workingStudent : 0;
        var basic = rules.basic(totalIncome);

        var deductions = in.socialInsurance()
                + lifeTotal
                + earthquake
                + spouseDeduction
                + specific
                + dependent
                + disability
                + widow
                + student
                + basic;
        var taxable = Math.max(adjusted - deductions, 0) / 1_000 * 1_000;
        if (taxable > rules.maxTaxableIncome) return excluded(Excluded.TAXABLE_OVER_LIMIT, in);
        var computed = rules.tax(taxable);
        var housing = Math.min(in.housingLoanCredit(), computed);
        var incomeTax = computed - housing;
        var annual = rules.withReconstruction(incomeTax);
        return new Result(
                null,
                in.salary(),
                salaryIncome,
                adjustment,
                adjusted,
                totalIncome,
                in.socialInsurance(),
                lifeTotal,
                earthquake,
                spouseDeduction,
                specific,
                dependent,
                disability,
                widow,
                student,
                basic,
                deductions,
                taxable,
                computed,
                housing,
                incomeTax,
                annual,
                in.withheldTax(),
                annual - in.withheldTax());
    }

    /** 12 月 31 日現在の年齢（誕生日の前日に年をとる） */
    static int age(LocalDate birthDate, LocalDate at) {
        return Period.between(birthDate.minusDays(1), at).getYears();
    }

    /** 新旧のうち大きい方、または両方の合計（上限あり）のうち大きい額 */
    private static long life(long newAmount, long oldAmount, long combinedLimit) {
        var both = newAmount > 0 && oldAmount > 0 ? Math.min(newAmount + oldAmount, combinedLimit) : 0;
        return Math.max(Math.max(newAmount, oldAmount), both);
    }

    private static boolean isSpecial(Disability d) {
        return d == Disability.SPECIAL || d == Disability.SPECIAL_COHABITING;
    }

    private static long disability(YearEndRules rules, Disability d) {
        return switch (d) {
            case NONE -> 0;
            case GENERAL -> rules.disabilityGeneral;
            case SPECIAL -> rules.disabilitySpecial;
            case SPECIAL_COHABITING -> rules.disabilitySpecialCohabiting;
        };
    }

    private static Result excluded(Excluded reason, Input in) {
        return new Result(
                reason, in.salary(), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, in.withheldTax(), 0);
    }
}
