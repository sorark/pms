package com.sorark.raku.system.approval;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 申请的状态。数据库存大写，接口用小写。 */
public enum ApprovalStatus {
    /** 承认中 */
    PENDING,
    /** 差し戻し：申请人修改后再申请，或取下げ */
    RETURNED,
    APPROVED,
    /** 却下（结束） */
    REJECTED,
    /** 取下げ（申请人撤回） */
    WITHDRAWN;

    /** 进行中（同一对象不能再新建申请） */
    public boolean active() {
        return this == PENDING || this == RETURNED;
    }

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static ApprovalStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
