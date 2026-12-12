package com.sorark.pms.expense;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 経費の区分：交通費・出張宿泊・接待交際・会議費・消耗品・書籍・その他 */
public enum ExpenseCategory {
    TRANSPORT,
    LODGING,
    ENTERTAINMENT,
    MEETING,
    SUPPLIES,
    BOOKS,
    OTHER;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static ExpenseCategory from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
