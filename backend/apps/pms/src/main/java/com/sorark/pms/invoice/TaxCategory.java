package com.sorark.pms.invoice;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.math.BigDecimal;
import java.util.Locale;

/** 消費税の税区分：標準税率 10% / 軽減税率 8% / 対象外。数据库存大写，接口用小写。 */
public enum TaxCategory {
    STANDARD(10),
    REDUCED(8),
    EXEMPT(0);

    private final int rate;

    TaxCategory(int rate) {
        this.rate = rate;
    }

    /** 税率（%） */
    public int rate() {
        return rate;
    }

    public BigDecimal ratio() {
        return BigDecimal.valueOf(rate).movePointLeft(2);
    }

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static TaxCategory from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
