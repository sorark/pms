package com.sorark.pms.purchase;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface PurchaseOrderRepository
        extends JpaRepository<PurchaseOrder, UUID>, JpaSpecificationExecutor<PurchaseOrder> {

    boolean existsByPartnerId(UUID partnerId);

    boolean existsByDeptId(UUID deptId);

    boolean existsBySalesOrderId(UUID salesOrderId);

    List<PurchaseOrder> findAllBySalesOrderIdOrderByNumber(UUID salesOrderId);
}
