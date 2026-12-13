package com.sorark.pms.project;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** プロジェクトの種類：SES / 受託開発 / 保守・運用 / 社内。数据库存大写，接口用小写。 */
public enum ProjectType {
    SES,
    DEVELOPMENT,
    MAINTENANCE,
    INTERNAL;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static ProjectType from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
