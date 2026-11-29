package com.sorark.raku.system.dept;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DeptRepository extends JpaRepository<Dept, UUID> {

    List<Dept> findAllByOrderBySortAscNameAsc();

    boolean existsByParentId(UUID parentId);
}
