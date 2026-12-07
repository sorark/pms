package com.sorark.pms.invoice;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 請求書の状態：下書き / 確定（発行済み）/ 取消。数据库存大写，接口用小写。 */
public enum InvoiceStatus {
    DRAFT,
    ISSUED,
    CANCELLED;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static InvoiceStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
