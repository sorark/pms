package com.sorark.pms.expense;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 交通手段：電車・バス・タクシー・新幹線/特急・飛行機・その他 */
public enum TransportMode {
    TRAIN,
    BUS,
    TAXI,
    SHINKANSEN,
    AIRPLANE,
    OTHER;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static TransportMode from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
