package com.sorark.pms.order;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface SalesOrderRepository extends JpaRepository<SalesOrder, UUID>, JpaSpecificationExecutor<SalesOrder> {

    boolean existsByPartnerId(UUID partnerId);

    boolean existsByDeptId(UUID deptId);

    boolean existsByProjectId(UUID projectId);
}
