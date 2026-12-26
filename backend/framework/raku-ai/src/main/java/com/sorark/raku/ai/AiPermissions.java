package com.sorark.raku.ai;

import static com.sorark.raku.system.permission.PermissionGroup.item;

import com.sorark.raku.system.permission.PermissionGroup;
import com.sorark.raku.system.permission.PermissionProvider;
import com.sorark.raku.system.permission.SystemPermissions;
import java.util.List;

/** AI 功能的权限码（raku.ai.permission 设为空字符串时不需要权限，登录即可）。 */
public final class AiPermissions implements PermissionProvider {

    /** 使用 AI 功能（粘贴内容填表等） */
    public static final String USE = "system:ai:use";

    @Override
    public List<PermissionGroup> permissionGroups() {
        return PermissionGroup.section(
                SystemPermissions.SECTION,
                PermissionGroup.of("system:ai", "permission.system.ai", item(USE, "permission.ai.use")));
    }
}
