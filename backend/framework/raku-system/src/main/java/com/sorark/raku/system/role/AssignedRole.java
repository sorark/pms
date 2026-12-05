package com.sorark.raku.system.role;

import java.util.UUID;

/**
 * 由 {@link RoleSource} 自动分配的角色。
 *
 * @param source 来源说明（用户画面中显示，如「権限ルール：人事部（含下级）」），不翻译的数据
 */
public record AssignedRole(UUID roleId, String source) {}
