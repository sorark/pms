package com.sorark.raku.system.permission;

import java.util.List;

/**
 * 声明权限码。框架和每个业务系统各提供一个（或多个）实现并注册为 Bean，
 * 角色管理页面据此列出可分配的权限；接口上用 {@code @PreAuthorize("hasAuthority('xxx:edit')")} 校验。
 */
public interface PermissionProvider {

    List<PermissionGroup> permissionGroups();
}
