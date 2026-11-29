package com.sorark.raku.system.permission;

import com.sorark.raku.core.i18n.Messages;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/system/permissions")
public class PermissionController {

    private final PermissionRegistry registry;
    private final Messages messages;

    public PermissionController(PermissionRegistry registry, Messages messages) {
        this.registry = registry;
        this.messages = messages;
    }

    /** 可分配的权限树（角色管理页面使用） */
    @GetMapping
    @PreAuthorize("hasAuthority('system:role:view')")
    public List<PermissionDtos.PermissionGroupResponse> tree() {
        return registry.tree(messages);
    }
}
