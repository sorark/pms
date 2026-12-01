package com.sorark.pms.dept;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DeptRepository extends JpaRepository<Dept, UUID> {

    List<Dept> findAllByOrderBySortAscCodeAsc();

    boolean existsByParentId(UUID parentId);

    boolean existsByCodeIgnoreCase(String code);

    boolean existsByCodeIgnoreCaseAndIdNot(String code, UUID id);
}
