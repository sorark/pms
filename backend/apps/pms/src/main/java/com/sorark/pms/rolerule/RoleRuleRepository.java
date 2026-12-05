package com.sorark.pms.rolerule;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RoleRuleRepository extends JpaRepository<RoleRule, UUID> {

    List<RoleRule> findAllByOrderByCreatedAtAsc();

    List<RoleRule> findAllByRoleIdIn(Collection<UUID> roleIds);

    boolean existsByRoleId(UUID roleId);

    boolean existsByDeptId(UUID deptId);

    boolean existsByPositionId(UUID positionId);
}
