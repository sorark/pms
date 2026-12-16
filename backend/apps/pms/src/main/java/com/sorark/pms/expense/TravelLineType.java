package com.sorark.pms.expense;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 旅費交通費の明細の種類：交通費・宿泊費 */
public enum TravelLineType {
    TRANSPORT,
    LODGING;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static TravelLineType from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
