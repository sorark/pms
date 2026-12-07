package com.sorark.pms.order;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 契約形態：準委任 / 請負 / 派遣 / 保守・その他。数据库存大写，接口用小写。 */
public enum ContractType {
    QUASI_MANDATE,
    CONTRACT_WORK,
    DISPATCH,
    OTHER;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static ContractType from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
