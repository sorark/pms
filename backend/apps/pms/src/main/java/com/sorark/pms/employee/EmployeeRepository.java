package com.sorark.pms.employee;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface EmployeeRepository extends JpaRepository<Employee, UUID>, JpaSpecificationExecutor<Employee> {

    /** 登录用户对应的社員（マイページ） */
    Optional<Employee> findByUserId(UUID userId);

    boolean existsByCodeIgnoreCase(String code);

    boolean existsByCodeIgnoreCaseAndIdNot(String code, UUID id);

    boolean existsByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCaseAndIdNot(String email, UUID id);

    boolean existsByUserId(UUID userId);

    boolean existsByUserIdAndIdNot(UUID userId, UUID id);

    /** 关联了登录用户的社員（権限ルールの判定） */
    List<Employee> findAllByUserIdIn(Collection<UUID> userIds);

    List<Employee> findAllByUserIdNotNull();

    boolean existsByDeptId(UUID deptId);

    List<Employee> findAllByDeptIdAndUserIdNotNull(UUID deptId);

    boolean existsByPositionId(UUID positionId);

    /** 所属会社として参照されている取引先（取引先の削除・協力会社の解除チェック） */
    boolean existsByPartnerId(UUID partnerId);
}
