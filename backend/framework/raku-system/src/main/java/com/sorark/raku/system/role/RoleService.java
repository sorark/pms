package com.sorark.raku.system.role;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.permission.PermissionRegistry;
import com.sorark.raku.system.role.RoleDtos.RoleCreateRequest;
import com.sorark.raku.system.role.RoleDtos.RoleResponse;
import com.sorark.raku.system.role.RoleDtos.RoleUpdateRequest;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.raku.system.user.UserNames;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class RoleService {

    private final RoleRepository repository;
    private final PermissionRegistry registry;
    private final SysUserRepository users;
    private final UserNames userNames;
    private final AutoRoles autoRoles;

    public RoleService(
            RoleRepository repository,
            PermissionRegistry registry,
            SysUserRepository users,
            UserNames userNames,
            AutoRoles autoRoles) {
        this.repository = repository;
        this.registry = registry;
        this.users = users;
        this.userNames = userNames;
        this.autoRoles = autoRoles;
    }

    /** 角色数量有限，不分页 */
    public List<RoleResponse> list() {
        var roles = repository.findAllByOrderByBuiltInDescCreatedAtAsc();
        var names = userNames.of(roles);
        return roles.stream().map(r -> RoleResponse.from(r, names)).toList();
    }

    public RoleResponse get(UUID id) {
        return toResponse(find(id));
    }

    @Transactional
    public RoleResponse create(RoleCreateRequest r) {
        if (repository.existsByCode(r.code()))
            throw ApiException.conflict("error.roleCodeExists").withField("code");
        var role = new Role(r.code(), r.name().trim(), trimToNull(r.description()), validPermissions(r.permissions()));
        return toResponse(repository.save(role));
    }

    @Transactional
    public RoleResponse update(UUID id, RoleUpdateRequest r) {
        var role = find(id);
        OptimisticLock.check(r.version(), role.getVersion());
        // 内置角色（超级管理员 *）的权限不可修改：提交的权限（画面原样带回的 *）不检查也不使用，只更新名称与说明
        var permissions = role.isBuiltIn() ? role.getPermissions() : validPermissions(r.permissions());
        role.update(r.name().trim(), trimToNull(r.description()), permissions);
        repository.flush(); // 让返回的 version 是更新后的值
        return toResponse(role);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var role = find(id);
        OptimisticLock.check(version, role.getVersion());
        if (role.isBuiltIn()) throw ApiException.badRequest("error.roleBuiltIn");
        // 自动分配的规则中还在使用（先修改规则）
        if (autoRoles.usesRole(id)) throw ApiException.conflict("error.roleInUseBySource");
        users.removeRoleFromAllUsers(id);
        repository.delete(role); // 逻辑删除
    }

    private RoleResponse toResponse(Role role) {
        return RoleResponse.from(role, userNames.of(role));
    }

    /** 只接受已注册的权限码；* 只能属于内置超级管理员 */
    private Set<String> validPermissions(Set<String> permissions) {
        for (var p : permissions) {
            if (!registry.allCodes().contains(p))
                throw ApiException.badRequest("error.permissionUnknown").withField("permissions");
        }
        return permissions;
    }

    private Role find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.roleNotFound"));
    }

    private static String trimToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
