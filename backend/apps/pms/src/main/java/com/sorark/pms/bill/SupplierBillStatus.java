package com.sorark.pms.bill;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 仕入の状態：下書き（事業部が登録・編集）/ 確定（経理が先方の請求書と照合済み、買掛金）。数据库存大写，接口用小写。 */
public enum SupplierBillStatus {
    DRAFT,
    CONFIRMED;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static SupplierBillStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
