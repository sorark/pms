package com.sorark.pms.salary;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 源泉徴収税額表の欄：甲欄（扶養控除等申告書の提出あり）/ 乙欄（なし、主たる給与が他社） */
public enum TaxColumn {
    KO,
    OTSU;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static TaxColumn from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
