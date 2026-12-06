package com.sorark.pms.partner;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 取引状態：取引中 / 取引停止（停止しても削除はしない）。数据库存大写，接口用小写。 */
public enum PartnerStatus {
    ACTIVE,
    STOPPED;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static PartnerStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
