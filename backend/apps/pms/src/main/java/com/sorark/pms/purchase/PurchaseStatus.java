package com.sorark.pms.purchase;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 発注の状態：下書き / 発注済み / 完了 / 取消。第 1 阶段は権限を持つ人が直接変更する。数据库存大写，接口用小写。 */
public enum PurchaseStatus {
    DRAFT,
    ORDERED,
    COMPLETED,
    CANCELLED;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static PurchaseStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
