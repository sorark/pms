package com.sorark.raku.system.permission;

import static com.sorark.raku.system.permission.PermissionGroup.item;

import java.util.List;

/** 框架自带的系统管理权限码。 */
public final class SystemPermissions implements PermissionProvider {

    /** 超级管理员拥有的通配权限：拥有全部已注册的权限码 */
    public static final String ALL = "*";

    public static final String USER_VIEW = "system:user:view";
    public static final String USER_EDIT = "system:user:edit";
    public static final String ROLE_VIEW = "system:role:view";
    public static final String ROLE_EDIT = "system:role:edit";
    public static final String DEPT_VIEW = "system:dept:view";
    public static final String DEPT_EDIT = "system:dept:edit";
    public static final String AUDIT_VIEW = "system:audit:view";
    /** 查看所有人的异步任务（含定时任务）；自己提交的任务无需权限 */
    public static final String JOB_VIEW = "system:job:view";
    /** 取消他人的异步任务 */
    public static final String JOB_EDIT = "system:job:edit";

    @Override
    public List<PermissionGroup> permissionGroups() {
        return List.of(
                PermissionGroup.of(
                        "system:user",
                        "permission.system.user",
                        item(USER_VIEW, "permission.view"),
                        item(USER_EDIT, "permission.edit")),
                PermissionGroup.of(
                        "system:role",
                        "permission.system.role",
                        item(ROLE_VIEW, "permission.view"),
                        item(ROLE_EDIT, "permission.edit")),
                PermissionGroup.of(
                        "system:dept",
                        "permission.system.dept",
                        item(DEPT_VIEW, "permission.view"),
                        item(DEPT_EDIT, "permission.edit")),
                PermissionGroup.of("system:audit", "permission.system.audit", item(AUDIT_VIEW, "permission.view")),
                PermissionGroup.of(
                        "system:job",
                        "permission.system.job",
                        item(JOB_VIEW, "permission.view"),
                        item(JOB_EDIT, "permission.edit")));
    }
}
