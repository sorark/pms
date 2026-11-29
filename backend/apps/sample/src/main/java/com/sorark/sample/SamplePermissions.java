package com.sorark.sample;

import static com.sorark.raku.system.permission.PermissionGroup.item;

import com.sorark.raku.system.permission.PermissionGroup;
import com.sorark.raku.system.permission.PermissionProvider;
import java.util.List;
import org.springframework.stereotype.Component;

/** 示例系统的权限码（文案见 messages*.properties）。角色管理页面中可分配。 */
@Component
public class SamplePermissions implements PermissionProvider {

    public static final String CUSTOMER_VIEW = "customer:view";
    public static final String CUSTOMER_EDIT = "customer:edit";

    @Override
    public List<PermissionGroup> permissionGroups() {
        return List.of(PermissionGroup.of(
                "customer",
                "permission.customer",
                item(CUSTOMER_VIEW, "permission.view"),
                item(CUSTOMER_EDIT, "permission.edit")));
    }
}
