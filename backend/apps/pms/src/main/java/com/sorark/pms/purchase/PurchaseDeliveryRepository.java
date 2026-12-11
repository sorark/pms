package com.sorark.pms.purchase;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PurchaseDeliveryRepository extends JpaRepository<PurchaseDelivery, UUID> {

    /** 新しい順 */
    List<PurchaseDelivery> findByPurchaseOrderIdOrderByDeliveredOnDescCreatedAtDesc(UUID purchaseOrderId);
}
