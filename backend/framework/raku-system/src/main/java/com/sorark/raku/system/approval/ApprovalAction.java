package com.sorark.raku.system.approval;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 时间线中的操作。 */
public enum ApprovalAction {
    SUBMIT,
    RESUBMIT,
    APPROVE,
    RETURN,
    REJECT,
    WITHDRAW;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static ApprovalAction from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
