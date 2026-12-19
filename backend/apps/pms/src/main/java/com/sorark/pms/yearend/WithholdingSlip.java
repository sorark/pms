package com.sorark.pms.yearend;

import java.time.LocalDate;
import java.util.List;

/**
 * 給与所得の源泉徴収票（受給者交付用）の記載内容。金額は円、記載しない欄は null（人数は 0 で空欄）。
 *
 * <p>年末調整した社員（{@code adjusted}）は年税額の計算結果と申告から、しなかった社員は支払金額・源泉徴収税額・社会保険料等だけ。マイナンバー・法人番号は交付用には記載しない
 */
public record WithholdingSlip(
        int year,
        /** 支給日がその年の給与計算がすべて確定している（でなければ透かし「未確定」） */
        boolean confirmed,
        boolean adjusted,

        // 支払を受ける者
        String employeeCode,
        String postalCode,
        String address,
        String name,
        String nameKana,
        String position,
        LocalDate birthDate,
        /** 中途就職の日（年の途中で入社）・中途退職の日 */
        LocalDate hired,
        LocalDate retired,

        // 支払金額等
        long payment,
        Long adjustedIncome,
        Long deductionTotal,
        long tax,

        // 配偶者・扶養親族等の数
        boolean spouse,
        boolean spouseElderly,
        Long spouseDeduction,
        int specific,
        int elderlyCohabiting,
        int elderly,
        int otherDependents,
        int specificRelatives,
        int under16,
        int specialDisabledCohabiting,
        int specialDisabled,
        int otherDisabled,
        int nonResidents,

        // 控除額等
        long socialInsurance,
        /** 社会保険料等のうち小規模企業共済等掛金（内書き） */
        Long smallBusiness,
        Long lifeInsurance,
        Long earthquakeInsurance,
        Long housingLoanCredit,
        Long lifeNewGeneral,
        Long lifeOldGeneral,
        Long lifeCareMedical,
        Long lifeNewPension,
        Long lifeOldPension,
        Long oldLongTerm,
        Long basic,
        Long incomeAdjustment,
        Long specificRelativeDeduction,
        /** 住宅借入金等特別控除可能額（算出税額を超えて控除しきれなかったとき） */
        Long housingLoanAvailable,

        // 氏名
        Person spouseName,
        Long spouseIncome,
        List<Person> dependents,
        List<Person> children,

        // 本人
        boolean minor,
        boolean otsu,
        Disability selfDisability,
        WidowStatus widow,
        boolean workingStudent,
        List<String> remarks,

        // 支払者
        String payerAddress,
        String payerName,
        String payerPhone) {

    /** 氏名欄：氏名・フリガナ・区分（非居住者 01、特定親族 10〜91、16 歳未満の国外居住は ○） */
    public record Person(String name, String nameKana, String category) {}
}
