package com.sorark.pms.bill;

import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface SupplierBillRepository
        extends JpaRepository<SupplierBill, UUID>, JpaSpecificationExecutor<SupplierBill> {

    boolean existsByPurchaseOrderId(UUID purchaseOrderId);

    boolean existsByPurchaseOrderIdAndBillingMonth(UUID purchaseOrderId, LocalDate billingMonth);

    List<SupplierBill> findAllByPurchaseOrderIdOrderByBillingMonth(UUID purchaseOrderId);

    /** 支払の消込で支払済み額を更新する仕入（同時に消込しても支払済み額が正しくなるよう行をロック） */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select b from SupplierBill b where b.id in :ids")
    List<SupplierBill> lockAllById(Collection<UUID> ids);
}
