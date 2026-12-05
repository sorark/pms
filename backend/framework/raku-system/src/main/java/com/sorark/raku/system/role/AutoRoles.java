package com.sorark.raku.system.role;

import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 汇总各 {@link RoleSource} 的角色：去掉内置角色、已删除的角色，同一角色只保留第一个来源。 */
@Component
@Transactional(readOnly = true)
public class AutoRoles {

    private final ObjectProvider<RoleSource> sources;
    private final RoleRepository roles;

    public AutoRoles(ObjectProvider<RoleSource> sources, RoleRepository roles) {
        this.sources = sources;
        this.roles = roles;
    }

    /** 各用户由来源带来的角色（没有的用户不在 Map 中） */
    public Map<UUID, List<AssignedRole>> of(Collection<UUID> userIds) {
        var list = sources.orderedStream().toList();
        if (list.isEmpty() || userIds.isEmpty()) return Map.of();
        var merged = new LinkedHashMap<UUID, LinkedHashMap<UUID, AssignedRole>>();
        for (var source : list) {
            source.rolesOf(userIds).forEach((userId, assigned) -> {
                var byRole = merged.computeIfAbsent(userId, k -> new LinkedHashMap<>());
                assigned.forEach(a -> byRole.putIfAbsent(a.roleId(), a));
            });
        }
        var allowed = assignable(
                merged.values().stream().flatMap(m -> m.keySet().stream()).collect(Collectors.toSet()));
        var result = new LinkedHashMap<UUID, List<AssignedRole>>();
        merged.forEach((userId, byRole) -> {
            var kept = byRole.values().stream()
                    .filter(a -> allowed.contains(a.roleId()))
                    .toList();
            if (!kept.isEmpty()) result.put(userId, kept);
        });
        return result;
    }

    public List<AssignedRole> of(UUID userId) {
        return of(List.of(userId)).getOrDefault(userId, List.of());
    }

    /** 由来源拥有这些角色之一的用户（内置角色不算） */
    public Set<UUID> usersWithAnyRole(Collection<UUID> roleIds) {
        var list = sources.orderedStream().toList();
        if (list.isEmpty() || roleIds.isEmpty()) return Set.of();
        var allowed = assignable(roleIds);
        if (allowed.isEmpty()) return Set.of();
        var users = new HashSet<UUID>();
        list.forEach(s -> users.addAll(s.usersWithAnyRole(allowed)));
        return users;
    }

    public boolean usesRole(UUID roleId) {
        return sources.orderedStream().anyMatch(s -> s.usesRole(roleId));
    }

    /** 来源可以分配的角色：存在（未删除）且不是内置角色 */
    private Set<UUID> assignable(Collection<UUID> roleIds) {
        if (roleIds.isEmpty()) return Set.of();
        return roles.findAllByIdIn(Set.copyOf(roleIds)).stream()
                .filter(r -> !r.isBuiltIn())
                .map(Role::getId)
                .collect(Collectors.toSet());
    }
}
