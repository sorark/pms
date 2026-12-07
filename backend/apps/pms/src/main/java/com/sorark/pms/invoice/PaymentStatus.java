package com.sorark.pms.invoice;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.math.BigDecimal;
import java.util.Locale;

/** 確定した請求書の入金状況：未入金 / 一部入金 / 入金済み（入金済み額と合計から決まる。保存しない）。接口用小写。 */
public enum PaymentStatus {
    UNPAID,
    PARTIAL,
    PAID;

    /** 入金済み額と合計から */
    public static PaymentStatus of(BigDecimal paid, BigDecimal total) {
        if (paid.compareTo(total) >= 0) return PAID;
        return paid.signum() > 0 ? PARTIAL : UNPAID;
    }

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static PaymentStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
