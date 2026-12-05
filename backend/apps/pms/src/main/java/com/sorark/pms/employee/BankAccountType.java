package com.sorark.pms.employee;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 預金種目：普通 / 当座 / 貯蓄。数据库存大写，接口用小写。 */
public enum BankAccountType {
    ORDINARY,
    CHECKING,
    SAVINGS;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static BankAccountType from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
