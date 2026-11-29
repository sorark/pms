package com.sorark.raku.system.permission;

import java.util.List;

/**
 * 一组权限码（通常对应一个功能模块）。label 是 messages*.properties 中的 key，按请求语言翻译后返回给前端。
 *
 * <p>权限码约定：{@code 模块:动作}，如 {@code customer:view}、{@code customer:edit}；框架自带的以 {@code system:} 开头。
 */
public record PermissionGroup(String code, String labelKey, List<Item> permissions) {

    public record Item(String code, String labelKey) {}

    public static PermissionGroup of(String code, String labelKey, Item... permissions) {
        return new PermissionGroup(code, labelKey, List.of(permissions));
    }

    public static Item item(String code, String labelKey) {
        return new Item(code, labelKey);
    }
}
