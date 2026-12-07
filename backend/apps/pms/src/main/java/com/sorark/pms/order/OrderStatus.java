package com.sorark.pms.order;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 受注の状態：見込み / 受注 / 完了 / 失注 / 取消。第 1 阶段は権限を持つ人が直接変更する。数据库存大写，接口用小写。 */
public enum OrderStatus {
    PROSPECT,
    ORDERED,
    COMPLETED,
    LOST,
    CANCELLED;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static OrderStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
