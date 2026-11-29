package com.sorark.sample.customer;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import java.util.Locale;

public enum CustomerStatus {
    ACTIVE,
    INACTIVE;

    @JsonValue
    public String value() {
        return name().toLowerCase(Locale.ROOT);
    }

    @JsonCreator
    public static CustomerStatus from(String value) {
        return valueOf(value.toUpperCase(Locale.ROOT));
    }
}
