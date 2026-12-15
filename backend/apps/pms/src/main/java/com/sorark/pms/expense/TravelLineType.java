package com.sorark.pms.expense;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 旅費交通費の明細の種類：交通費・宿泊費・日当（日帰り）・日当（宿泊）。日当は旅費規程の定額 */
public enum TravelLineType {
    TRANSPORT,
    LODGING,
    PER_DIEM_DAY,
    PER_DIEM_STAY;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static TravelLineType from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
