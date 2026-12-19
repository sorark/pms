package com.sorark.pms.yearend;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/**
 * 障害者の区分：なし / 一般 / 特別 / 同居特別（同居特別は扶養親族だけ）
 */
public enum Disability {
    NONE,
    GENERAL,
    SPECIAL,
    SPECIAL_COHABITING;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static Disability from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
