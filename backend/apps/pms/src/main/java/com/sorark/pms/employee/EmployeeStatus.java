package com.sorark.pms.employee;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

/** 在籍状态：不保存，按业务时区的今天与退職日计算（退職日已过为退職）。 */
public enum EmployeeStatus {
    ACTIVE,
    RETIRED;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static EmployeeStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
