package com.sorark.pms.bill;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.math.RoundingMode;
import java.util.Locale;

/** 消費税の端数処理（先方の請求書に合わせる）：切り捨て / 四捨五入 / 切り上げ。数据库存大写，接口用小写。 */
public enum TaxRounding {
    DOWN(RoundingMode.DOWN),
    HALF_UP(RoundingMode.HALF_UP),
    UP(RoundingMode.UP);

    private final RoundingMode mode;

    TaxRounding(RoundingMode mode) {
        this.mode = mode;
    }

    public RoundingMode mode() {
        return mode;
    }

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static TaxRounding from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
