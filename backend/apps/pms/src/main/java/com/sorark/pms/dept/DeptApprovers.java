package com.sorark.pms.dept;

import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.approval.ApprovalStepDef;
import com.sorark.raku.system.permission.PermissionHolders;
import java.time.Clock;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * 所属部署の承認者：申請の部署から上位へたどり、承認権限を持つ在籍社員（アカウントあり・申請者以外）がいる最初の部署の人を承認者にする。
 *
 * <p>例：第一開発部の社員の申請は第一開発部の部長へ、部長本人の申請は上位部署（事業部・本部）の承認者へ。 最上位までいない場合（社長の申請など）・部署がない場合は権限を持つ全員（従来どおり）。
 * 承認者は申請（再申請）時に決まり、その後の異動は進行中の申請に反映されない。
 */
@Component
public class DeptApprovers {

    private final DeptRepository depts;
    private final EmployeeRepository employees;
    private final PermissionHolders holders;
    private final RakuSystemProperties system;
    private final Clock clock;

    DeptApprovers(
            DeptRepository depts,
            EmployeeRepository employees,
            PermissionHolders holders,
            RakuSystemProperties system,
            Clock clock) {
        this.depts = depts;
        this.employees = employees;
        this.holders = holders;
        this.system = system;
        this.clock = clock;
    }

    /**
     * @param deptId 申請の部署（社員の所属部署、発注の部署など）。null のときは権限を持つ全員
     * @param applicantId 申請者（ログインユーザー）。承認者に含めない
     */
    public ApprovalStepDef step(String nameKey, String permission, UUID deptId, UUID applicantId) {
        var allowed = new HashSet<>(holders.all(permission, Set.of(applicantId)));
        var today = LocalDate.now(clock.withZone(system.zone()));
        var visited = new HashSet<UUID>();
        for (var id = deptId; id != null && visited.add(id); ) {
            var users = employees.findAllByDeptIdAndUserIdNotNull(id).stream()
                    .filter(e -> e.getRetireDate() == null || !e.getRetireDate().isBefore(today))
                    .map(e -> e.getUserId())
                    .filter(allowed::contains)
                    .distinct()
                    .toList();
            if (!users.isEmpty()) return ApprovalStepDef.users(nameKey, users);
            id = depts.findById(id).map(Dept::getParentId).orElse(null);
        }
        return ApprovalStepDef.permission(nameKey, permission);
    }
}
