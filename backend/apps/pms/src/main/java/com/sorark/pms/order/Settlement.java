package com.sorark.pms.order;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 精算条件：精算なし / 上下割（基準時間の下限〜上限を外れた時間を超過単価・控除単価で精算）。数据库存大写，接口用小写。 */
public enum Settlement {
    NONE,
    RANGE;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static Settlement from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
