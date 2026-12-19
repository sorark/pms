package com.sorark.pms.yearend;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/**
 * 寡婦・ひとり親：なし / 寡婦 / ひとり親
 */
public enum WidowStatus {
    NONE,
    WIDOW,
    SINGLE_PARENT;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static WidowStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
