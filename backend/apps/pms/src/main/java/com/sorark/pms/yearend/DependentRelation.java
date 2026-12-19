package com.sorark.pms.yearend;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/**
 * 続柄：配偶者 / 子 / 父母 / その他
 */
public enum DependentRelation {
    SPOUSE,
    CHILD,
    PARENT,
    OTHER;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static DependentRelation from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
