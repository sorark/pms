package com.sorark.raku.system.security;

import com.sorark.raku.system.permission.PermissionRegistry;
import com.sorark.raku.system.permission.SystemPermissions;
import com.sorark.raku.system.role.AutoRoles;
import com.sorark.raku.system.role.Role;
import com.sorark.raku.system.role.RoleRepository;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.TreeSet;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 用户的有效权限：所属角色（手动分配 ∪ {@link com.sorark.raku.system.role.RoleSource} 自动分配）权限的并集；
 * 含 * 时展开为全部已注册权限码。
 * 每次请求从数据库读取，角色调整、禁用账号立即生效（不依赖 token 中的内容）。
 */
@Component
@Transactional(readOnly = true)
public class UserAuthorities {

    private final SysUserRepository users;
    private final RoleRepository roles;
    private final PermissionRegistry registry;
    private final AutoRoles autoRoles;

    public UserAuthorities(
            SysUserRepository users, RoleRepository roles, PermissionRegistry registry, AutoRoles autoRoles) {
        this.users = users;
        this.roles = roles;
        this.registry = registry;
        this.autoRoles = autoRoles;
    }

    /** 启用中的用户；已删除或已禁用返回空 */
    public Optional<SysUser> activeUser(UUID userId) {
        return users.findById(userId).filter(SysUser::isActive);
    }

    /** 有效角色：手动分配 ∪ 自动分配 */
    public List<Role> rolesOf(SysUser user) {
        var ids = new HashSet<>(user.getRoleIds());
        autoRoles.of(user.getId()).forEach(a -> ids.add(a.roleId()));
        return roles.findAllByIdIn(ids);
    }

    /** 服务端鉴权用：展开后的权限码 */
    public List<String> authoritiesOf(SysUser user) {
        var granted = granted(user);
        if (granted.contains(SystemPermissions.ALL)) {
            var all = new TreeSet<>(registry.allCodes());
            all.add(SystemPermissions.ALL);
            return List.copyOf(all);
        }
        return List.copyOf(granted);
    }

    /** 返回给前端：超级管理员为 ["*"]，其余为实际权限码 */
    public List<String> clientPermissionsOf(SysUser user) {
        var granted = granted(user);
        return granted.contains(SystemPermissions.ALL) ? List.of(SystemPermissions.ALL) : List.copyOf(granted);
    }

    private TreeSet<String> granted(SysUser user) {
        var set = new TreeSet<String>();
        // 只保留仍然注册的权限码（代码中删除的权限自动失效）
        rolesOf(user)
                .forEach(r ->
                        r.getPermissions().stream().filter(registry::isKnown).forEach(set::add));
        return set;
    }
}
