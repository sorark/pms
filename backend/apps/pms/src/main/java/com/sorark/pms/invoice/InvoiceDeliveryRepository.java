package com.sorark.pms.invoice;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InvoiceDeliveryRepository extends JpaRepository<InvoiceDelivery, UUID> {

    /** 新しい順 */
    List<InvoiceDelivery> findByInvoiceIdOrderByDeliveredOnDescCreatedAtDesc(UUID invoiceId);
}
