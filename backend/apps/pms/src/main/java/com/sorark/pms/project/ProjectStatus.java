package com.sorark.pms.project;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** プロジェクトの状態：提案中 / 進行中 / 完了 / 失注・中止。数据库存大写，接口用小写。 */
public enum ProjectStatus {
    PROPOSAL,
    ACTIVE,
    COMPLETED,
    LOST;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static ProjectStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
