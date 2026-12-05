package com.sorark.raku.system.permission;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * 拥有某权限的用户（启用中、未删除，按当前的角色计算）。用于决定通知、承认的对象：
 *
 * <pre>{@code
 * // 社員修改了自己的联系方式 → 通知人事担当（employee:edit）
 * notifications.notify(holders.recipients("employee:edit", Set.of(me)), notification);
 * }</pre>
 */
@Component
public class PermissionHolders {

    private static final String SQL = """
            select distinct u.id from sys.app_user u
              join sys.user_role ur on ur.user_id = u.id and ur.deleted_at is null
              join sys.role r on r.id = ur.role_id and r.deleted_at is null
              join sys.role_permission rp on rp.role_id = r.id and rp.deleted_at is null
             where u.deleted_at is null and u.status = 'ACTIVE' and rp.permission in (:perms)
            """;

    private final JdbcClient jdbc;

    public PermissionHolders(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 能使用该权限的人：明确拥有的人与超级管理员（* 权限）。判断「有没有人能处理」时用 */
    public List<UUID> all(String permission, Collection<UUID> exclude) {
        return query(List.of(permission, SystemPermissions.ALL), exclude);
    }

    /**
     * 通知对象：明确拥有该权限的人；没有时为超级管理员（避免超级管理员收到所有业务的通知）。
     *
     * @param exclude 不算在内的人（如操作人、申请人本人）
     */
    public List<UUID> recipients(String permission, Collection<UUID> exclude) {
        var explicit = query(List.of(permission), exclude);
        return explicit.isEmpty() ? query(List.of(SystemPermissions.ALL), exclude) : explicit;
    }

    private List<UUID> query(List<String> perms, Collection<UUID> exclude) {
        var skip = Set.copyOf(exclude);
        return jdbc.sql(SQL).param("perms", perms).query(UUID.class).list().stream()
                .filter(id -> !skip.contains(id))
                .toList();
    }
}
