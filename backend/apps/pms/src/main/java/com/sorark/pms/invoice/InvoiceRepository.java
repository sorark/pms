package com.sorark.pms.invoice;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface InvoiceRepository extends JpaRepository<Invoice, UUID>, JpaSpecificationExecutor<Invoice> {

    boolean existsByPartnerId(UUID partnerId);

    boolean existsByOrderId(UUID orderId);

    /** 消込のとき入金済み額を更新する請求書（同時に消込しても入金済み額が正しくなるよう行をロック） */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select i from Invoice i where i.id in :ids")
    List<Invoice> lockAllById(Collection<UUID> ids);

    /** 督促の対象：確定・残高あり・支払期限（today より前）を過ぎた・まだ通知していない */
    @Query("""
            select i from Invoice i
            where i.status = com.sorark.pms.invoice.InvoiceStatus.ISSUED
              and i.paidAmount < i.total and i.dueDate < :today and i.dunnedAt is null
            order by i.dueDate, i.number""")
    List<Invoice> findToDun(@org.springframework.data.repository.query.Param("today") java.time.LocalDate today);
}
