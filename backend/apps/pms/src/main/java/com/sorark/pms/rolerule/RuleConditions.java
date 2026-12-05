package com.sorark.pms.rolerule;

import com.sorark.pms.employee.EmployeeType;
import java.util.Set;
import java.util.UUID;

/**
 * 権限ルールの条件（空の項目は「すべて」）。
 *
 * @param includeChildren 下位部署の社員も含む
 * @param positionAndAbove 指定した役職以上（役職の並び順 sort が同じか小さい）
 */
public record RuleConditions(
        UUID deptId,
        boolean includeChildren,
        UUID positionId,
        boolean positionAndAbove,
        Set<EmployeeType> employeeTypes) {

    public boolean isEmpty() {
        return deptId == null && positionId == null && (employeeTypes == null || employeeTypes.isEmpty());
    }
}
