package com.sorark.pms.yearend;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** 源泉徴収票の配偶者・扶養親族の人数と氏名欄（令和 8 年分、12 月 31 日現在の年齢） */
class WithholdingSlipFamilyTest {

    private static final YearEndRules RULES = YearEndRules.of(2026).orElseThrow();
    private static final BigDecimal Z = BigDecimal.ZERO;

    private static YearEndDependent dep(
            String name,
            DependentRelation r,
            String birth,
            long income,
            boolean together,
            Disability d,
            boolean nonRes) {
        return new YearEndDependent(
                name, null, r, LocalDate.parse(birth), BigDecimal.valueOf(income), together, d, nonRes, null);
    }

    private static YearEndDeclaration declaration(List<YearEndDependent> deps) {
        var d = new YearEndDeclaration(UUID.randomUUID(), 2026);
        d.update(
                new YearEndDeclaration.Values(
                        Disability.NONE, WidowStatus.NONE, false, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, Z, null, null),
                deps,
                List.of());
        return d;
    }

    @Test
    void countsEachKindOfDependent() {
        var f = WithholdingSlipService.family(
                RULES,
                2026,
                5_000_000,
                declaration(List.of(
                        dep("配偶者", DependentRelation.SPOUSE, "1955-01-01", 0, true, Disability.SPECIAL, false),
                        dep("大学生", DependentRelation.CHILD, "2005-05-05", 0, true, Disability.NONE, false),
                        dep("高校生", DependentRelation.CHILD, "2009-05-05", 0, true, Disability.GENERAL, false),
                        dep("幼児", DependentRelation.CHILD, "2020-05-05", 0, true, Disability.NONE, true),
                        dep("父", DependentRelation.PARENT, "1940-01-01", 0, true, Disability.SPECIAL_COHABITING, false),
                        dep("祖母", DependentRelation.OTHER, "1935-01-01", 0, false, Disability.NONE, false),
                        // 特定親族（所得 90 万円：特定親族特別控除 61 万円 → 区分 20）
                        dep("アルバイト", DependentRelation.CHILD, "2006-05-05", 900_000, true, Disability.NONE, false),
                        // 所得超過の 30 歳：対象外
                        dep("社会人", DependentRelation.CHILD, "1996-05-05", 3_000_000, false, Disability.NONE, false))));

        assertThat(f.spouse()).isTrue();
        assertThat(f.spouseElderly()).isTrue();
        assertThat(f.spouseIncome()).isZero();
        assertThat(f.specific()).isEqualTo(1);
        assertThat(f.elderly()).isEqualTo(2);
        assertThat(f.elderlyCohabiting()).isEqualTo(1);
        assertThat(f.otherDependents()).isEqualTo(1);
        assertThat(f.specificRelatives()).isEqualTo(1);
        assertThat(f.under16()).isEqualTo(1);
        // 特別障害者：配偶者と父（父は同居）、その他の障害者：高校生
        assertThat(f.specialDisabled()).isEqualTo(2);
        assertThat(f.specialDisabledCohabiting()).isEqualTo(1);
        assertThat(f.otherDisabled()).isEqualTo(1);
        assertThat(f.nonResidents()).isEqualTo(1);
        assertThat(f.young()).isTrue();
        // 氏名欄は 4 人まで、5 人目は摘要
        assertThat(f.dependents()).extracting(WithholdingSlip.Person::name).containsExactly("大学生", "高校生", "父", "祖母");
        assertThat(f.remarks()).containsExactly("(5)アルバイト 20");
        assertThat(f.children()).containsExactly(new WithholdingSlip.Person("幼児", null, "○"));
    }

    @Test
    void spouseSpecialDeductionIsListedWithoutTheMark() {
        var f = WithholdingSlipService.family(
                RULES,
                2026,
                5_000_000,
                declaration(List.of(
                        dep("配偶者", DependentRelation.SPOUSE, "1990-01-01", 1_000_000, true, Disability.NONE, false))));
        // 配偶者特別控除：控除対象配偶者ではない（「有」なし）が、氏名と合計所得は記載する
        assertThat(f.spouse()).isFalse();
        assertThat(f.spouseName().name()).isEqualTo("配偶者");
        assertThat(f.spouseIncome()).isEqualTo(1_000_000);
    }

    @Test
    void eraOfTheYear() {
        assertThat(WithholdingSlipPdfRenderer.era(LocalDate.of(2026, 12, 31))).isEqualTo("令和8");
    }
}
