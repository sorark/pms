package com.sorark.pms.order;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 明細の単位：人月 / 時間 / 式。数据库存大写，接口用小写。 */
public enum OrderUnit {
    MONTH,
    HOUR,
    LOT;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static OrderUnit from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
