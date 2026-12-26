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
    /** 信用額度変更申請的最终承认（承认机制的示例） */
    public static final String CUSTOMER_APPROVE = "customer:approve";

    @Override
    public List<PermissionGroup> permissionGroups() {
        // 分类（角色管理画面的小标题）与菜单组对应
        return PermissionGroup.section(
                "permission.section.business",
                PermissionGroup.of(
                        "customer",
                        "permission.customer",
                        item(CUSTOMER_VIEW, "permission.view"),
                        item(CUSTOMER_EDIT, "permission.edit"),
                        item(CUSTOMER_APPROVE, "permission.approve")));
    }
}
