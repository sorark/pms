package com.sorark.raku.system.dept;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.dept.DeptDtos.DeptRequest;
import com.sorark.raku.system.dept.DeptDtos.DeptResponse;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.raku.system.user.UserNames;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class DeptService {

    private final DeptRepository repository;
    private final SysUserRepository users;
    private final UserNames userNames;

    public DeptService(DeptRepository repository, SysUserRepository users, UserNames userNames) {
        this.repository = repository;
        this.users = users;
        this.userNames = userNames;
    }

    public List<DeptResponse> list() {
        var depts = repository.findAllByOrderBySortAscNameAsc();
        var names = userNames.of(depts);
        return depts.stream().map(d -> DeptResponse.from(d, names)).toList();
    }

    @Transactional
    public DeptResponse create(DeptRequest r) {
        requireParent(r.parentId());
        return toResponse(repository.save(new Dept(r.parentId(), r.name().trim(), r.sort())));
    }

    @Transactional
    public DeptResponse update(UUID id, DeptRequest r) {
        var dept = find(id);
        OptimisticLock.check(r.version(), dept.getVersion());
        if (r.parentId() != null) {
            requireParent(r.parentId());
            if (isSelfOrDescendant(id, r.parentId()))
                throw ApiException.badRequest("error.deptParentInvalid").withField("parentId");
        }
        dept.update(r.parentId(), r.name().trim(), r.sort());
        repository.flush(); // 让返回的 version 是更新后的值
        return toResponse(dept);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var dept = find(id);
        OptimisticLock.check(version, dept.getVersion());
        if (repository.existsByParentId(id)) throw ApiException.conflict("error.deptHasChildren");
        if (users.existsByDeptId(id)) throw ApiException.conflict("error.deptHasUsers");
        repository.delete(dept);
    }

    private DeptResponse toResponse(Dept dept) {
        return DeptResponse.from(dept, userNames.of(dept));
    }

    /** 防止把部门移动到自己或自己的下级下面，形成环 */
    private boolean isSelfOrDescendant(UUID id, UUID candidate) {
        var parents = new HashMap<UUID, UUID>();
        repository.findAll().forEach(d -> parents.put(d.getId(), d.getParentId()));
        for (var cur = candidate; cur != null; cur = parents.get(cur)) {
            if (cur.equals(id)) return true;
        }
        return false;
    }

    /** 上级部门必须存在（输入项错误，显示在「上级部门」下） */
    private void requireParent(UUID parentId) {
        if (parentId != null && !repository.existsById(parentId)) {
            throw ApiException.badRequest("error.deptNotFound").withField("parentId");
        }
    }

    private Dept find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.deptNotFound"));
    }
}
