package com.sorark.raku.system.job;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 任务状态。数据库存大写，接口用小写。 */
public enum JobStatus {
    /** 等待执行（含失败后等待重试） */
    QUEUED,
    RUNNING,
    SUCCEEDED,
    FAILED,
    CANCELLED;

    public boolean finished() {
        return this == SUCCEEDED || this == FAILED || this == CANCELLED;
    }

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static JobStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
