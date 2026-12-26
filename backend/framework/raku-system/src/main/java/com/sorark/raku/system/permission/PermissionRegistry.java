package com.sorark.raku.system.permission;

import com.sorark.raku.core.i18n.Messages;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

/** 汇总所有 {@link PermissionProvider} 声明的权限码。 */
public class PermissionRegistry {

    private final List<PermissionGroup> groups;
    private final Set<String> codes;

    public PermissionRegistry(Collection<PermissionProvider> providers) {
        // 框架自带的权限（system:）放在业务权限之后，与菜单中系统管理在最后一致
        var declared =
                providers.stream().flatMap(p -> p.permissionGroups().stream()).toList();
        var business = declared.stream().filter(g -> !isFramework(g));
        var framework = declared.stream().filter(PermissionRegistry::isFramework);
        this.groups = Stream.concat(business, framework).toList();
        var all = new LinkedHashSet<String>();
        for (var g : groups) {
            for (var p : g.permissions()) {
                if (!all.add(p.code())) throw new IllegalStateException("Duplicate permission code: " + p.code());
            }
        }
        this.codes = Set.copyOf(all);
    }

    private static boolean isFramework(PermissionGroup g) {
        return g.code().startsWith("system:");
    }

    public Set<String> allCodes() {
        return codes;
    }

    public boolean isKnown(String code) {
        return SystemPermissions.ALL.equals(code) || codes.contains(code);
    }

    /** 权限树（文案按当前请求语言翻译） */
    public List<PermissionDtos.PermissionGroupResponse> tree(Messages messages) {
        return groups.stream()
                .map(g -> new PermissionDtos.PermissionGroupResponse(
                        g.code(),
                        messages.get(g.labelKey()),
                        g.sectionKey() == null ? null : messages.get(g.sectionKey()),
                        g.permissions().stream()
                                .map(p -> new PermissionDtos.PermissionResponse(p.code(), messages.get(p.labelKey())))
                                .toList()))
                .toList();
    }
}
