package com.sorark.sample.auth;

import com.sorark.sample.user.UserRole;
import java.util.List;

/** 权限码：与前端 Access / requirePermission 使用的字符串一致。 */
public final class Permissions {

    public static final String USER_VIEW = "user:view";
    public static final String USER_EDIT = "user:edit";

    /** 全部权限码；前端用 "*" 表示 */
    public static final List<String> ALL = List.of(USER_VIEW, USER_EDIT);

    public static final String WILDCARD = "*";

    private Permissions() {}

    /** 角色 → 实际授予的权限（用于后端鉴权） */
    public static List<String> of(UserRole role) {
        return switch (role) {
            case ADMIN -> ALL;
            case EDITOR -> List.of(USER_VIEW, USER_EDIT);
            case VIEWER -> List.of(USER_VIEW);
        };
    }

    /** 返回给前端的权限列表：管理员为 ["*"] */
    public static List<String> forClient(UserRole role) {
        return role == UserRole.ADMIN ? List.of(WILDCARD) : of(role);
    }
}
