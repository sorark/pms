package com.sorark.pms.payroll;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * 給与明細の行。code は計算で作る行の種類（BASE・ALLOWANCE・FIXED_OVERTIME・OVERTIME・ABSENCE・HEALTH・CARE・PENSION・CHILD・
 * EMPLOYMENT・INCOME_TAX・RESIDENT_TAX）、人事が追加した行は OTHER
 */
@Embeddable
public record PayslipLine(
        @Enumerated(EnumType.STRING) @Column(nullable = false, length = 20)
        Kind kind,

        @Column(nullable = false, length = 30) String code,
        @Column(nullable = false, length = 50) String name,
        @Column(nullable = false, precision = 15, scale = 2) BigDecimal amount,
        /** 支給のうち所得税の課税対象（控除は false） */
        @Column(nullable = false) boolean taxable) {

    public enum Kind {
        EARNING,
        DEDUCTION;

        @com.fasterxml.jackson.annotation.JsonValue
        public String value() {
            return name().toLowerCase(java.util.Locale.ROOT);
        }

        @com.fasterxml.jackson.annotation.JsonCreator
        public static Kind from(String value) {
            return valueOf(value.toUpperCase(java.util.Locale.ROOT));
        }
    }

    /** 社会保険・雇用保険の控除（課税所得から差し引く） */
    public static final java.util.Set<String> SOCIAL =
            java.util.Set.of("HEALTH", "CARE", "PENSION", "CHILD", "EMPLOYMENT");

    public PayslipLine {
        amount = amount == null ? null : amount.setScale(2, RoundingMode.UNNECESSARY);
    }

    static PayslipLine earning(String code, String name, BigDecimal amount, boolean taxable) {
        return new PayslipLine(Kind.EARNING, code, name, amount, taxable);
    }

    static PayslipLine deduction(String code, String name, BigDecimal amount) {
        return new PayslipLine(Kind.DEDUCTION, code, name, amount, false);
    }
}
