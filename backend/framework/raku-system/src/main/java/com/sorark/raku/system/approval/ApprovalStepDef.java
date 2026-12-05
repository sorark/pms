package com.sorark.raku.system.approval;

import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * 承认路线中的一步：由「有某权限的人」或「指定的用户」承认（任意一人承认即进入下一步）。
 *
 * @param nameKey 步骤名的文案 key，如 approval.step.manager
 * @param permission 有此权限的人可以承认（按当时的角色判断，角色调整立即生效）
 * @param userIds 指定的承认人（如申请人的上司）；与 permission 二选一
 */
public record ApprovalStepDef(String nameKey, String permission, List<UUID> userIds) {

    public ApprovalStepDef {
        Objects.requireNonNull(nameKey, "nameKey");
        userIds = userIds == null ? List.of() : List.copyOf(userIds);
        if ((permission == null) == userIds.isEmpty())
            throw new IllegalArgumentException("either permission or userIds is required");
    }

    public static ApprovalStepDef permission(String nameKey, String permission) {
        return new ApprovalStepDef(nameKey, Objects.requireNonNull(permission), List.of());
    }

    public static ApprovalStepDef users(String nameKey, Collection<UUID> userIds) {
        return new ApprovalStepDef(
                nameKey,
                null,
                userIds.stream().filter(Objects::nonNull).distinct().toList());
    }
}
