package com.sorark.raku.system.permission;

import java.util.Arrays;
import java.util.List;

/**
 * 一组权限码（通常对应一个功能模块）。label 是 messages*.properties 中的 key，按请求语言翻译后返回给前端。
 *
 * <p>权限码约定：{@code 模块:动作}，如 {@code customer:view}、{@code customer:edit}；框架自带的以 {@code system:} 开头。
 *
 * <p>{@code sectionKey} 是可选的分类（如与菜单组对应），角色管理画面按分类加小标题；用 {@link #section} 指定。
 */
public record PermissionGroup(String code, String labelKey, List<Item> permissions, String sectionKey) {

    public record Item(String code, String labelKey) {}

    public PermissionGroup(String code, String labelKey, List<Item> permissions) {
        this(code, labelKey, permissions, null);
    }

    public static PermissionGroup of(String code, String labelKey, Item... permissions) {
        return new PermissionGroup(code, labelKey, List.of(permissions));
    }

    public static Item item(String code, String labelKey) {
        return new Item(code, labelKey);
    }

    /** 把几组权限放进同一个分类（{@code sectionKey} 为 messages 的 key），按给出的顺序显示 */
    public static List<PermissionGroup> section(String sectionKey, PermissionGroup... groups) {
        return Arrays.stream(groups)
                .map(g -> new PermissionGroup(g.code(), g.labelKey(), g.permissions(), sectionKey))
                .toList();
    }
}
