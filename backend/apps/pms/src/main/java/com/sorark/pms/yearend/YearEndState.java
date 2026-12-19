package com.sorark.pms.yearend;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/**
 * 年末調整の申告の状態（画面表示用）：未提出 / 承認中 / 差し戻し / 確定。
 * 承認中・差し戻しは框架の承認（進行中の申請）から判断し、申告には入力中（OPEN）か確定（CONFIRMED）だけを保存する。
 */
public enum YearEndState {
    OPEN,
    PENDING,
    RETURNED,
    CONFIRMED;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static YearEndState from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
