package com.sorark.pms.rolerule;

import com.sorark.pms.employee.EmployeeType;
import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.Set;
import java.util.stream.Collectors;

/** 社員種別の集合 ⇔ カンマ区切りの文字列（空集合は null = すべて）。 */
@Converter
class EmployeeTypesConverter implements AttributeConverter<Set<EmployeeType>, String> {

    @Override
    public String convertToDatabaseColumn(Set<EmployeeType> types) {
        if (types == null || types.isEmpty()) return null;
        return EnumSet.copyOf(types).stream().map(Enum::name).collect(Collectors.joining(","));
    }

    @Override
    public Set<EmployeeType> convertToEntityAttribute(String value) {
        if (value == null || value.isBlank()) return EnumSet.noneOf(EmployeeType.class);
        return Arrays.stream(value.split(","))
                .map(EmployeeType::valueOf)
                .collect(Collectors.toCollection(() -> EnumSet.noneOf(EmployeeType.class)));
    }
}
