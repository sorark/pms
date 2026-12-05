package com.sorark.pms.rolerule;

import com.sorark.raku.system.role.AssignedRole;
import com.sorark.raku.system.role.RoleSource;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 権限ルール（部署 × 役職 × 社員種別 → ロール）によるロールの自動付与。 */
@Component
@Transactional(readOnly = true)
public class PmsRoleSource implements RoleSource {

    private final RoleRuleRepository rules;
    private final RuleMatcher matcher;
    private final RuleLabels labels;

    public PmsRoleSource(RoleRuleRepository rules, RuleMatcher matcher, RuleLabels labels) {
        this.rules = rules;
        this.matcher = matcher;
        this.labels = labels;
    }

    @Override
    public Map<UUID, List<AssignedRole>> rolesOf(Collection<UUID> userIds) {
        var all = rules.findAllByOrderByCreatedAtAsc();
        if (all.isEmpty() || userIds.isEmpty()) return Map.of();
        var employees = matcher.candidates(userIds);
        if (employees.isEmpty()) return Map.of();
        var org = matcher.org();
        var result = new LinkedHashMap<UUID, List<AssignedRole>>();
        for (var e : employees) {
            for (var rule : all) {
                var c = rule.conditions();
                if (org.matches(c, e))
                    result.computeIfAbsent(e.getUserId(), k -> new ArrayList<>())
                            .add(new AssignedRole(rule.getRoleId(), labels.source(c, org)));
            }
        }
        return result;
    }

    @Override
    public Set<UUID> usersWithAnyRole(Collection<UUID> roleIds) {
        var matched = rules.findAllByRoleIdIn(roleIds);
        if (matched.isEmpty()) return Set.of();
        var org = matcher.org();
        var users = new HashSet<UUID>();
        for (var e : matcher.candidates(null)) {
            if (matched.stream().anyMatch(r -> org.matches(r.conditions(), e))) users.add(e.getUserId());
        }
        return users;
    }

    @Override
    public boolean usesRole(UUID roleId) {
        return rules.existsByRoleId(roleId);
    }
}
