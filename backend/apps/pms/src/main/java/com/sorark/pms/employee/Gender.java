package com.sorark.pms.employee;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 性別（未填写为 null）。数据库存大写，接口用小写。 */
public enum Gender {
    MALE,
    FEMALE,
    OTHER;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static Gender from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
