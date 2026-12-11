package com.sorark.pms.partner;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 振込手数料の負担：当方負担（請求額どおり振り込む）/ 先方負担（手数料を差し引いて振り込む）。数据库存大写，接口用小写。 */
public enum TransferFeeBearer {
    OURS,
    THEIRS;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static TransferFeeBearer from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
