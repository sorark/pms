package com.sorark.pms.invoice;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 請求書の送付方法：メール（システムから送信）/ 郵送 / 手渡し。数据库存大写，接口用小写。 */
public enum DeliveryMethod {
    MAIL,
    POST,
    HAND;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static DeliveryMethod from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
