package com.sorark.pms.worktime;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 作業区分：受注明細の作業 / 待機 / 研修 / 社内開発 / その他。数据库存大写，接口用小写。 */
public enum WorkCategory {
    ORDER,
    STANDBY,
    TRAINING,
    INTERNAL,
    OTHER;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static WorkCategory from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
