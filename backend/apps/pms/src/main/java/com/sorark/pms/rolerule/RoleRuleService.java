package com.sorark.pms.rolerule;

import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeType;
import com.sorark.pms.position.PositionRepository;
import com.sorark.pms.rolerule.RoleRuleDtos.MatchedRole;
import com.sorark.pms.rolerule.RoleRuleDtos.RoleRuleRequest;
import com.sorark.pms.rolerule.RoleRuleDtos.RoleRuleResponse;
import com.sorark.pms.rolerule.RoleRuleDtos.RuleMember;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.role.Role;
import com.sorark.raku.system.role.RoleRepository;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.raku.system.user.UserNames;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class RoleRuleService {

    private final RoleRuleRepository repository;
    private final RoleRepository roles;
    private final DeptRepository depts;
    private final PositionRepository positions;
    private final SysUserRepository users;
    private final RuleMatcher matcher;
    private final RuleLabels labels;
    private final UserNames userNames;

    public RoleRuleService(
            RoleRuleRepository repository,
            RoleRepository roles,
            DeptRepository depts,
            PositionRepository positions,
            SysUserRepository users,
            RuleMatcher matcher,
            RuleLabels labels,
            UserNames userNames) {
        this.repository = repository;
        this.roles = roles;
        this.depts = depts;
        this.positions = positions;
        this.users = users;
        this.matcher = matcher;
        this.labels = labels;
        this.userNames = userNames;
    }

    public List<RoleRuleResponse> list() {
        var rules = repository.findAllByOrderByCreatedAtAsc();
        return toResponses(rules);
    }

    /**
     * 部署・役職・社員種別に合うルールのロール（同じロールは最初のルールの理由だけ）。社員の登録前・アカウント作成前の表示用で、
     * 実際の付与はアカウントが紐付き在籍中になってから（{@link PmsRoleSource}）
     */
    public List<MatchedRole> matchedRoles(UUID deptId, UUID positionId, EmployeeType type) {
        var all = repository.findAllByOrderByCreatedAtAsc();
        if (all.isEmpty()) return List.of();
        var org = matcher.org();
        var names = roles.findAllById(all.stream().map(RoleRule::getRoleId).collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(Role::getId, Role::getName));
        var result = new LinkedHashMap<UUID, MatchedRole>();
        for (var rule : all) {
            if (!org.matches(rule.conditions(), deptId, positionId, type) || !names.containsKey(rule.getRoleId()))
                continue;
            result.putIfAbsent(
                    rule.getRoleId(),
                    new MatchedRole(
                            rule.getRoleId(), names.get(rule.getRoleId()), labels.source(rule.conditions(), org)));
        }
        return List.copyOf(result.values());
    }

    /** ルールの対象者 */
    public List<RuleMember> members(UUID id) {
        return preview(find(id).conditions());
    }

    /** 保存前の試算：条件に合う対象者 */
    public List<RuleMember> preview(RuleConditions conditions) {
        if (conditions.isEmpty()) return List.of();
        var org = matcher.org();
        var matched = matcher.candidates(null).stream()
                .filter(e -> org.matches(conditions, e))
                .sorted(Comparator.comparing(Employee::getCode))
                .toList();
        var usernames = users
                .findAllById(matched.stream().map(Employee::getUserId).toList())
                .stream()
                .collect(Collectors.toMap(SysUser::getId, SysUser::getUsername));
        return matched.stream()
                .map(e -> new RuleMember(
                        e.getId(),
                        e.getCode(),
                        e.getName(),
                        e.getDeptId() == null || !org.depts().containsKey(e.getDeptId())
                                ? null
                                : org.depts().get(e.getDeptId()).getName(),
                        e.getPositionId() == null || !org.positions().containsKey(e.getPositionId())
                                ? null
                                : org.positions().get(e.getPositionId()).getName(),
                        e.getType(),
                        usernames.get(e.getUserId())))
                .toList();
    }

    @Transactional
    public RoleRuleResponse create(RoleRuleRequest request) {
        var conditions = validate(request);
        var rule = repository.save(new RoleRule(conditions, request.roleId(), request.normalizedNote()));
        return toResponses(List.of(rule)).getFirst();
    }

    @Transactional
    public RoleRuleResponse update(UUID id, RoleRuleRequest request) {
        var rule = find(id);
        OptimisticLock.check(request.version(), rule.getVersion());
        var conditions = validate(request);
        rule.update(conditions, request.roleId(), request.normalizedNote());
        repository.flush();
        return toResponses(List.of(rule)).getFirst();
    }

    @Transactional
    public void delete(UUID id, long version) {
        var rule = find(id);
        OptimisticLock.check(version, rule.getVersion());
        repository.delete(rule);
    }

    private RuleConditions validate(RoleRuleRequest request) {
        var c = request.toConditions();
        if (c.isEmpty()) throw ApiException.badRequest("error.roleRuleEmpty");
        if (c.deptId() != null && !depts.existsById(c.deptId()))
            throw ApiException.badRequest("error.deptNotFound").withField("deptId");
        if (c.positionId() != null && !positions.existsById(c.positionId()))
            throw ApiException.badRequest("error.positionNotFound").withField("positionId");
        var role = roles.findById(request.roleId())
                .orElseThrow(() -> ApiException.badRequest("error.roleNotFound").withField("roleId"));
        if (role.isBuiltIn())
            throw ApiException.badRequest("error.roleRuleBuiltIn").withField("roleId");
        return c;
    }

    private List<RoleRuleResponse> toResponses(List<RoleRule> rules) {
        if (rules.isEmpty()) return List.of();
        var org = matcher.org();
        var candidates = matcher.candidates(null);
        var roleNames = roles
                .findAllByIdIn(
                        Set.copyOf(rules.stream().map(RoleRule::getRoleId).toList()))
                .stream()
                .collect(Collectors.toMap(Role::getId, Function.identity()));
        var names = userNames.of(rules);
        return rules.stream()
                .map(r -> {
                    var c = r.conditions();
                    var role = roleNames.get(r.getRoleId());
                    int count = (int)
                            candidates.stream().filter(e -> org.matches(c, e)).count();
                    return new RoleRuleResponse(
                            r.getId(),
                            c.deptId(),
                            c.includeChildren(),
                            c.positionId(),
                            c.positionAndAbove(),
                            c.employeeTypes().stream().sorted().toList(),
                            r.getRoleId(),
                            role == null ? "?" : role.getName(),
                            labels.conditions(c, org),
                            r.getNote(),
                            count,
                            r.getVersion(),
                            r.getCreatedAt(),
                            names.name(r.getCreatedBy()),
                            r.getUpdatedAt(),
                            names.name(r.getUpdatedBy()));
                })
                .toList();
    }

    private RoleRule find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.roleRuleNotFound"));
    }
}
