package com.sorark.pms.rolerule;

import com.sorark.pms.employee.EmployeeType;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/** 権限ルール接口的请求 / 响应，字段与前端 types/role-rule.ts 对齐。 */
public final class RoleRuleDtos {

    private RoleRuleDtos() {}

    public record RoleRuleResponse(
            UUID id,
            @Schema(nullable = true) UUID deptId,
            boolean includeChildren,
            @Schema(nullable = true) UUID positionId,
            boolean positionAndAbove,
            /** 空 = すべての社員種別 */
            List<EmployeeType> employeeTypes,
            UUID roleId,
            String roleName,
            /** 条件の文章（例：人事部（下位部署を含む）・部長以上） */
            String conditionLabel,
            @Schema(nullable = true) String note,
            /** 現在このルールでロールが付与されているユーザー数 */
            int memberCount,
            long version,
            Instant createdAt,
            @Schema(nullable = true) String createdByName,
            Instant updatedAt,
            @Schema(nullable = true) String updatedByName) {}

    /** 条件（新規・編集の画面で対象者を試算するときも使う） */
    public record RuleConditionsRequest(
            @Schema(nullable = true) UUID deptId,

            @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
            boolean includeChildren,

            @Schema(nullable = true) UUID positionId,

            @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
            boolean positionAndAbove,

            @Schema(nullable = true) Set<EmployeeType> employeeTypes) {

        RuleConditions toConditions() {
            return new RuleConditions(
                    deptId,
                    deptId != null && includeChildren,
                    positionId,
                    positionId != null && positionAndAbove,
                    employeeTypes == null ? Set.of() : employeeTypes);
        }
    }

    public record RoleRuleRequest(
            @Schema(nullable = true) UUID deptId,

            @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
            boolean includeChildren,

            @Schema(nullable = true) UUID positionId,

            @Schema(requiredMode = Schema.RequiredMode.REQUIRED)
            boolean positionAndAbove,

            @Schema(nullable = true) Set<EmployeeType> employeeTypes,
            @NotNull(message = "{validation.required}") UUID roleId,

            @Schema(nullable = true) @Size(max = 200, message = "{validation.size}")
            String note,

            /** 编辑时必填：读取时的版本号（乐观锁）；新建时为空 */
            @Schema(nullable = true) Long version) {

        RuleConditions toConditions() {
            return new RuleConditionsRequest(deptId, includeChildren, positionId, positionAndAbove, employeeTypes)
                    .toConditions();
        }

        String normalizedNote() {
            return note == null || note.isBlank() ? null : note.trim();
        }
    }

    /** ルールの対象者（ログインユーザーが紐付いた在籍中の社員） */
    public record RuleMember(
            UUID employeeId,
            String code,
            String name,
            @Schema(nullable = true) String deptName,
            @Schema(nullable = true) String positionName,
            EmployeeType type,
            @Schema(nullable = true) String username) {}

    /** 部署・役職・社員種別から自動で付与されるロール（社員登録・アカウント作成の画面で表示） */
    public record MatchedRole(
            UUID roleId,
            String roleName,
            /** 付与の理由（例：権限ルール：人事部・部長以上） */
            String source) {}
}
