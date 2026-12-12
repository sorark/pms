package com.sorark.pms.worktime;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/**
 * 作業表の状態（画面表示用）：未提出 / 承認中 / 差し戻し / 承認済み。
 * 承認中・差し戻しは框架の承認（進行中の申請）から判断し、作業表には未確定（OPEN）か承認済みだけを保存する。
 */
public enum WorkMonthState {
    OPEN,
    PENDING,
    RETURNED,
    APPROVED;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static WorkMonthState from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
