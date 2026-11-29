package com.sorark.sample.user;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 数据库存大写（ADMIN），接口用小写（admin），与前端一致。 */
public enum UserRole {
    ADMIN,
    EDITOR,
    VIEWER;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static UserRole from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
