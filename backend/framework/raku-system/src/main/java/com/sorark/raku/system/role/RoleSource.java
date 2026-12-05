package com.sorark.raku.system.role;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 自动分配角色的来源（业务系统实现为 Bean，可以有多个）。例如按部门、职位决定角色：
 *
 * <pre>{@code
 * @Component
 * class OrgRoleSource implements RoleSource {
 *     public Map<UUID, List<AssignedRole>> rolesOf(Collection<UUID> userIds) { ... 按社員的部署・役職匹配规则 ... }
 *     public Set<UUID> usersWithAnyRole(Collection<UUID> roleIds) { ... 反查 ... }
 *     public boolean usesRole(UUID roleId) { ... 规则中是否用到 ... }
 * }
 * }</pre>
 *
 * <ul>
 *   <li>用户的有效角色 = 手动分配的角色 ∪ 各来源的角色，每次请求计算，所以条件变化（异动、退职、规则修改）立即生效
 *   <li>内置角色（超级管理员）不能由来源分配，返回了也会被忽略
 *   <li>鉴权、当前用户信息、通知对象（{@link com.sorark.raku.system.permission.PermissionHolders}）、用户画面都会包含来源的角色
 * </ul>
 */
public interface RoleSource {

    /** 这些用户由来源带来的角色（批量调用：用户一览按页调用一次）。没有的用户可以不放进 Map */
    Map<UUID, List<AssignedRole>> rolesOf(Collection<UUID> userIds);

    /** 由来源拥有这些角色之一的用户（反查：通知对象、承认人计算用）。不需要过滤禁用、删除的用户 */
    Set<UUID> usersWithAnyRole(Collection<UUID> roleIds);

    /** 角色是否被来源使用（如规则中指定了该角色）。使用中的角色不能删除 */
    default boolean usesRole(UUID roleId) {
        return false;
    }
}
