package com.sorark.sample.customer;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 客户等级。数据库存大写（KEY），接口用小写（key），与前端一致。 */
public enum CustomerLevel {
    KEY,
    NORMAL,
    POTENTIAL;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static CustomerLevel from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
