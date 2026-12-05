package com.sorark.pms.rolerule;

import com.sorark.pms.dept.Dept;
import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.position.Position;
import com.sorark.pms.position.PositionRepository;
import com.sorark.raku.system.RakuSystemProperties;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 権限ルールの判定。対象は「ログインユーザーが紐付き、在籍中（入社日 ≦ 今日 ≦ 退職日）」の社員。
 * 部署・役職はデータ量が少ないため毎回まとめて読み込んでメモリ上で判定する。
 */
@Component
@Transactional(readOnly = true)
public class RuleMatcher {

    private final DeptRepository depts;
    private final PositionRepository positions;
    private final EmployeeRepository employees;
    private final RakuSystemProperties system;
    private final Clock clock;

    public RuleMatcher(
            DeptRepository depts,
            PositionRepository positions,
            EmployeeRepository employees,
            RakuSystemProperties system,
            Clock clock) {
        this.depts = depts;
        this.positions = positions;
        this.employees = employees;
        this.system = system;
        this.clock = clock;
    }

    /** 判定に使う組織情報（部署の親子関係・役職の並び順） */
    public Org org() {
        var children = new HashMap<UUID, List<UUID>>();
        var deptList = depts.findAll();
        deptList.forEach(d -> {
            if (d.getParentId() != null)
                children.computeIfAbsent(d.getParentId(), k -> new ArrayList<>())
                        .add(d.getId());
        });
        return new Org(
                children,
                deptList.stream().collect(Collectors.toMap(Dept::getId, d -> d)),
                positions.findAll().stream().collect(Collectors.toMap(Position::getId, p -> p)));
    }

    /** ルール対象になりうる社員（ログインユーザーあり・在籍中）。userIds が null のときは全員 */
    public List<Employee> candidates(Collection<UUID> userIds) {
        var today = LocalDate.now(clock.withZone(system.zone()));
        var list = userIds == null ? employees.findAllByUserIdNotNull() : employees.findAllByUserIdIn(userIds);
        return list.stream()
                .filter(e -> !e.getHireDate().isAfter(today))
                .filter(e -> e.getRetireDate() == null || !e.getRetireDate().isBefore(today))
                .toList();
    }

    public record Org(Map<UUID, List<UUID>> children, Map<UUID, Dept> depts, Map<UUID, Position> positions) {

        public boolean matches(RuleConditions c, Employee e) {
            if (c.isEmpty()) return false; // 条件なしのルールは誰にも適用しない（保存時にも禁止）
            if (c.deptId() != null) {
                if (e.getDeptId() == null) return false;
                var ok = c.includeChildren()
                        ? subtree(c.deptId()).contains(e.getDeptId())
                        : c.deptId().equals(e.getDeptId());
                if (!ok) return false;
            }
            if (c.positionId() != null) {
                if (e.getPositionId() == null) return false;
                if (c.positionAndAbove()) {
                    var rule = positions.get(c.positionId());
                    var own = positions.get(e.getPositionId());
                    if (rule == null || own == null || own.getSort() > rule.getSort()) return false;
                } else if (!c.positionId().equals(e.getPositionId())) return false;
            }
            var types = c.employeeTypes();
            return types == null || types.isEmpty() || types.contains(e.getType());
        }

        /** 部署自身と全下位部署 */
        public Set<UUID> subtree(UUID id) {
            var result = new HashSet<UUID>();
            var stack = new ArrayList<>(List.of(id));
            while (!stack.isEmpty()) {
                var cur = stack.removeLast();
                if (result.add(cur)) stack.addAll(children.getOrDefault(cur, List.of()));
            }
            return result;
        }
    }
}
