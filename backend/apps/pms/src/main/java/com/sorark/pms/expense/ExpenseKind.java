package com.sorark.pms.expense;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 精算の種類：経費精算 / 旅費交通費精算（社員ごと・月ごとに 1 件） */
public enum ExpenseKind {
    EXPENSE,
    TRAVEL;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static ExpenseKind from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
