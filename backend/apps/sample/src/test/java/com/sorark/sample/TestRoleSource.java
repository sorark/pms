package com.sorark.sample;

import com.sorark.raku.system.role.AssignedRole;
import com.sorark.raku.system.role.RoleSource;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

/**
 * 测试用的自动分配角色来源（框架 RoleSource 的回归测试）：测试中 assign，测试后 clear。
 * 业务系统中通常按部门、职位等规则计算（见 pms 的権限ルール）。
 */
public class TestRoleSource implements RoleSource {

    private final Map<UUID, List<AssignedRole>> assignments = new ConcurrentHashMap<>();

    public void assign(UUID userId, UUID roleId, String source) {
        assignments.computeIfAbsent(userId, k -> new ArrayList<>()).add(new AssignedRole(roleId, source));
    }

    public void clear() {
        assignments.clear();
    }

    @Override
    public Map<UUID, List<AssignedRole>> rolesOf(Collection<UUID> userIds) {
        return assignments.entrySet().stream()
                .filter(e -> userIds.contains(e.getKey()))
                .collect(Collectors.toMap(Map.Entry::getKey, e -> List.copyOf(e.getValue())));
    }

    @Override
    public Set<UUID> usersWithAnyRole(Collection<UUID> roleIds) {
        return assignments.entrySet().stream()
                .filter(e -> e.getValue().stream().anyMatch(a -> roleIds.contains(a.roleId())))
                .map(Map.Entry::getKey)
                .collect(Collectors.toSet());
    }

    @Override
    public boolean usesRole(UUID roleId) {
        return assignments.values().stream()
                .flatMap(List::stream)
                .anyMatch(a -> a.roleId().equals(roleId));
    }
}
