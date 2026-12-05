package com.sorark.raku.system.approval;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 承认步骤的状态。 */
public enum ApprovalStepStatus {
    /** 还没轮到 */
    WAITING,
    /** 轮到这一步 */
    PENDING,
    APPROVED,
    RETURNED,
    REJECTED,
    /** 因取下げ、差し戻し、却下而不再进行 */
    CANCELLED;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static ApprovalStepStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
