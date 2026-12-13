package com.sorark.pms.dept;

import com.sorark.pms.dept.DeptDtos.DeptRequest;
import com.sorark.pms.dept.DeptDtos.DeptResponse;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.order.SalesOrderRepository;
import com.sorark.pms.project.ProjectRepository;
import com.sorark.pms.purchase.PurchaseOrderRepository;
import com.sorark.pms.rolerule.RoleRuleRepository;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.user.UserNames;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class DeptService {

    private final DeptRepository repository;
    private final EmployeeRepository employees;
    private final RoleRuleRepository roleRules;
    private final SalesOrderRepository orders;
    private final ProjectRepository projects;
    private final PurchaseOrderRepository purchases;
    private final UserNames userNames;

    public DeptService(
            DeptRepository repository,
            EmployeeRepository employees,
            RoleRuleRepository roleRules,
            SalesOrderRepository orders,
            ProjectRepository projects,
            PurchaseOrderRepository purchases,
            UserNames userNames) {
        this.repository = repository;
        this.employees = employees;
        this.roleRules = roleRules;
        this.orders = orders;
        this.projects = projects;
        this.purchases = purchases;
        this.userNames = userNames;
    }

    public List<DeptResponse> list() {
        var depts = repository.findAllByOrderBySortAscCodeAsc();
        var names = userNames.of(depts);
        return depts.stream().map(d -> DeptResponse.from(d, names)).toList();
    }

    /** 部署自身及所有下位部署的 ID（按部署筛选社員时包含下位部署） */
    public Set<UUID> selfAndDescendants(UUID id) {
        var children = new HashMap<UUID, List<UUID>>();
        repository.findAll().forEach(d -> {
            if (d.getParentId() != null)
                children.computeIfAbsent(d.getParentId(), k -> new ArrayList<>())
                        .add(d.getId());
        });
        var result = new HashSet<UUID>();
        var stack = new ArrayList<UUID>(List.of(id));
        while (!stack.isEmpty()) {
            var cur = stack.removeLast();
            if (result.add(cur)) stack.addAll(children.getOrDefault(cur, List.of()));
        }
        return result;
    }

    @Transactional
    public DeptResponse create(DeptRequest request) {
        var r = request.normalized();
        requireParent(r.parentId());
        if (repository.existsByCodeIgnoreCase(r.code()))
            throw ApiException.conflict("error.codeExists").withField("code");
        return toResponse(repository.save(new Dept(r.parentId(), r.code(), r.name(), r.sort())));
    }

    @Transactional
    public DeptResponse update(UUID id, DeptRequest request) {
        var r = request.normalized();
        var dept = find(id);
        OptimisticLock.check(r.version(), dept.getVersion());
        if (r.parentId() != null) {
            requireParent(r.parentId());
            if (selfAndDescendants(id).contains(r.parentId()))
                throw ApiException.badRequest("error.deptParentInvalid").withField("parentId");
        }
        if (repository.existsByCodeIgnoreCaseAndIdNot(r.code(), id))
            throw ApiException.conflict("error.codeExists").withField("code");
        dept.update(r.parentId(), r.code(), r.name(), r.sort());
        repository.flush(); // 让返回的 version 是更新后的值
        return toResponse(dept);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var dept = find(id);
        OptimisticLock.check(version, dept.getVersion());
        if (repository.existsByParentId(id)) throw ApiException.conflict("error.deptHasChildren");
        if (employees.existsByDeptId(id)) throw ApiException.conflict("error.deptHasEmployees");
        if (roleRules.existsByDeptId(id)) throw ApiException.conflict("error.deptInRoleRule");
        if (orders.existsByDeptId(id)) throw ApiException.conflict("error.deptHasOrders");
        if (projects.existsByDeptId(id)) throw ApiException.conflict("error.deptHasProjects");
        if (purchases.existsByDeptId(id)) throw ApiException.conflict("error.deptHasPurchases");
        repository.delete(dept);
    }

    private DeptResponse toResponse(Dept dept) {
        return DeptResponse.from(dept, userNames.of(dept));
    }

    /** 上位部署必须存在（输入项错误，显示在「上位部署」下） */
    private void requireParent(UUID parentId) {
        if (parentId != null && !repository.existsById(parentId))
            throw ApiException.badRequest("error.deptNotFound").withField("parentId");
    }

    private Dept find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.deptNotFound"));
    }
}
