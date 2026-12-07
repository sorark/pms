package com.sorark.pms.payment;

import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 入金。消込（allocations）で同じ顧客の請求書に充当する。消込額の合計は入金額以下（残りは未消込）。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("payment")
@Table(name = "payment")
public class Payment extends AuditableEntity {

    /** 入金の内容（消込以外）。Service で検査した値 */
    public record Header(
            UUID partnerId,
            LocalDate paymentDate,
            BigDecimal amount,
            Currency currency,
            PaymentMethod method,
            String note) {}

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false)
    private UUID partnerId;

    @Column(nullable = false)
    private LocalDate paymentDate;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal amount;

    @Column(nullable = false, length = 3)
    private Currency currency;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PaymentMethod method;

    @Column(length = 500)
    private String note;

    @ElementCollection
    @CollectionTable(name = "payment_allocation", joinColumns = @JoinColumn(name = "payment_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<PaymentAllocation> allocations = new ArrayList<>();

    protected Payment() {}

    public Payment(Header header, List<PaymentAllocation> allocations) {
        update(header, allocations);
    }

    public void update(Header h, List<PaymentAllocation> allocations) {
        this.partnerId = h.partnerId();
        this.paymentDate = h.paymentDate();
        // 小数位の違いだけでは変更にしない
        this.amount = this.amount != null && this.amount.compareTo(h.amount()) == 0 ? this.amount : h.amount();
        this.currency = h.currency();
        this.method = h.method();
        this.note = h.note();
        if (!this.allocations.equals(allocations)) {
            this.allocations.clear();
            this.allocations.addAll(allocations);
        }
    }

    public UUID getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public UUID getPartnerId() {
        return partnerId;
    }

    public LocalDate getPaymentDate() {
        return paymentDate;
    }

    public BigDecimal getAmount() {
        return amount;
    }

    public Currency getCurrency() {
        return currency;
    }

    public PaymentMethod getMethod() {
        return method;
    }

    public String getNote() {
        return note;
    }

    public List<PaymentAllocation> getAllocations() {
        return List.copyOf(allocations);
    }

    /** 消込額の合計 */
    public BigDecimal allocated() {
        return allocations.stream().map(PaymentAllocation::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
