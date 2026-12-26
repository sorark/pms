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
    public static final String AUDIT_VIEW = "system:audit:view";
    /** 查看所有人的异步任务（含定时任务）；自己提交的任务无需权限 */
    public static final String JOB_VIEW = "system:job:view";
    /** 取消他人的异步任务 */
    public static final String JOB_EDIT = "system:job:edit";
    /** 查看所有申请（承认）；自己提交的、轮到自己承认的无需权限 */
    public static final String APPROVAL_VIEW = "system:approval:view";

    /** 框架权限的分类（角色管理画面的「系统管理」） */
    public static final String SECTION = "permission.section.system";

    @Override
    public List<PermissionGroup> permissionGroups() {
        return PermissionGroup.section(
                SECTION,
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
                PermissionGroup.of("system:audit", "permission.system.audit", item(AUDIT_VIEW, "permission.view")),
                PermissionGroup.of(
                        "system:job",
                        "permission.system.job",
                        item(JOB_VIEW, "permission.view"),
                        item(JOB_EDIT, "permission.edit")),
                PermissionGroup.of(
                        "system:approval", "permission.system.approval", item(APPROVAL_VIEW, "permission.view")));
    }
}
