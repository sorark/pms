package com.sorark.pms.payment;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 入金方法：振込 / その他（現金・相殺など）。数据库存大写，接口用小写。 */
public enum PaymentMethod {
    TRANSFER,
    OTHER;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static PaymentMethod from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
