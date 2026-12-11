package com.sorark.pms.bill;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface SupplierBillRepository
        extends JpaRepository<SupplierBill, UUID>, JpaSpecificationExecutor<SupplierBill> {

    boolean existsByPurchaseOrderId(UUID purchaseOrderId);

    boolean existsByPurchaseOrderIdAndBillingMonth(UUID purchaseOrderId, LocalDate billingMonth);

    List<SupplierBill> findAllByPurchaseOrderIdOrderByBillingMonth(UUID purchaseOrderId);
}
