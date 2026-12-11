package com.sorark.pms.payable;

import com.sorark.pms.payment.PaymentMethod;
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

/** 支払：協力会社への一回の振込（または他の方法での支払）。消込（allocations）で同じ仕入先の確定した仕入に充当し、支払額は消込額の合計。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("supplierPayment")
@Table(name = "supplier_payment")
public class SupplierPayment extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false)
    private UUID partnerId;

    @Column(nullable = false)
    private LocalDate paymentDate;

    /** 支払額（振り込んだ額 = 消込額の合計） */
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
    @CollectionTable(name = "supplier_payment_allocation", joinColumns = @JoinColumn(name = "payment_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<SupplierPaymentAllocation> allocations = new ArrayList<>();

    protected SupplierPayment() {}

    public SupplierPayment(
            UUID partnerId,
            LocalDate paymentDate,
            Currency currency,
            PaymentMethod method,
            String note,
            List<SupplierPaymentAllocation> allocations) {
        update(partnerId, paymentDate, currency, method, note, allocations);
    }

    public void update(
            UUID partnerId,
            LocalDate paymentDate,
            Currency currency,
            PaymentMethod method,
            String note,
            List<SupplierPaymentAllocation> allocations) {
        this.partnerId = partnerId;
        this.paymentDate = paymentDate;
        this.currency = currency;
        this.method = method;
        this.note = note;
        if (!this.allocations.equals(allocations)) {
            this.allocations.clear();
            this.allocations.addAll(allocations);
        }
        var sum = allocations.stream().map(SupplierPaymentAllocation::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
        // 小数位の違いだけでは変更にしない
        this.amount = this.amount != null && this.amount.compareTo(sum) == 0 ? this.amount : sum;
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

    public List<SupplierPaymentAllocation> getAllocations() {
        return List.copyOf(allocations);
    }

    /** 先方負担で差し引いた振込手数料の合計 */
    public BigDecimal fee() {
        return allocations.stream().map(SupplierPaymentAllocation::fee).reduce(BigDecimal.ZERO, BigDecimal::add);
    }
}
