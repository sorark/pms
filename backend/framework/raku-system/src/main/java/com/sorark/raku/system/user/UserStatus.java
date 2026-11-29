package com.sorark.raku.system.user;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 数据库存大写，接口用小写。 */
public enum UserStatus {
    ACTIVE,
    DISABLED;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static UserStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
