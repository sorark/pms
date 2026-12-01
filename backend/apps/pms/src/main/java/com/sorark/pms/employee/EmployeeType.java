package com.sorark.pms.employee;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 社員種別：正社員 / 契約社員 / 個人事業主 / BP（合作公司的人员）。数据库存大写，接口用小写。 */
public enum EmployeeType {
    REGULAR,
    CONTRACT,
    FREELANCE,
    PARTNER;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static EmployeeType from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
