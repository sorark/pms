package com.sorark.pms.expense;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/**
 * 経費精算の状態（画面・API 用）：未申請（却下・取下げを含む）/ 承認中 / 差し戻し / 承認済み / 経理確認済み / 支払済み。
 * 承認中・差し戻しは框架の承認から判断する
 */
public enum ExpenseState {
    OPEN,
    PENDING,
    RETURNED,
    APPROVED,
    CONFIRMED,
    PAID;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static ExpenseState from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
