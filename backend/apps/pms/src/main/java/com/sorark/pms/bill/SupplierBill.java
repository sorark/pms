package com.sorark.pms.bill;

import com.sorark.raku.system.audit.AuditIgnore;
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
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.OptimisticLock;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/**
 * 仕入（協力会社から受け取った請求書の計上）。発注 × 対象月で一件、番号（B2026-0001）は登録時に採番する。
 * 下書きは事業部が編集・削除でき、経理が先方の請求書と照合して確定すると買掛金になる（確定後は変更できず、誤りは経理が下書きに戻す）。
 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("supplierBill")
@Table(name = "supplier_bill")
public class SupplierBill extends AuditableEntity {

    /** 仕入の内容（明細・添付以外）。Service で検査・計算した値。billingMonth は月初日 */
    public record Header(
            LocalDate billDate,
            String supplierInvoiceNo,
            LocalDate dueDate,
            TaxRounding taxRounding,
            BigDecimal subtotal,
            BigDecimal tax,
            BigDecimal total,
            String note) {}

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, length = 20, updatable = false)
    private String number;

    @Column(nullable = false, updatable = false)
    private UUID purchaseOrderId;

    @Column(nullable = false)
    private UUID partnerId;

    @Column(nullable = false, updatable = false)
    private LocalDate billingMonth;

    @Column(nullable = false)
    private LocalDate billDate;

    @Column(length = 50)
    private String supplierInvoiceNo;

    @Column(nullable = false)
    private LocalDate dueDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private SupplierBillStatus status;

    @Column(nullable = false, length = 3)
    private Currency currency;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private TaxRounding taxRounding;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal subtotal;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal tax;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal total;

    @Column(length = 1000)
    private String note;

    private Instant confirmedAt;

    /** 支払済み額（消込額 + 先方負担の手数料の合計）。支払の登録・変更で再計算し、仕入の編集とは競合させない */
    @AuditIgnore
    @OptimisticLock(excluded = true)
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal paidAmount = BigDecimal.ZERO.setScale(2);

    private UUID confirmedBy;

    @ElementCollection
    @CollectionTable(name = "supplier_bill_line", joinColumns = @JoinColumn(name = "bill_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<SupplierBillLine> lines = new ArrayList<>();

    @ElementCollection
    @CollectionTable(name = "supplier_bill_file", joinColumns = @JoinColumn(name = "bill_id"))
    @OrderColumn(name = "sort_order")
    @Column(name = "file_id", nullable = false)
    @BatchSize(size = 100)
    private List<UUID> fileIds = new ArrayList<>();

    protected SupplierBill() {}

    public SupplierBill(
            String number,
            UUID purchaseOrderId,
            UUID partnerId,
            LocalDate billingMonth,
            Currency currency,
            Header header,
            List<SupplierBillLine> lines,
            List<UUID> fileIds) {
        this.number = number;
        this.purchaseOrderId = purchaseOrderId;
        this.partnerId = partnerId;
        this.billingMonth = billingMonth;
        this.currency = currency;
        this.status = SupplierBillStatus.DRAFT;
        update(header, lines, fileIds);
    }

    /** 下書きの内容を変更する（状態の検査は Service） */
    public void update(Header h, List<SupplierBillLine> lines, List<UUID> fileIds) {
        this.billDate = h.billDate();
        this.supplierInvoiceNo = h.supplierInvoiceNo();
        this.dueDate = h.dueDate();
        this.taxRounding = h.taxRounding();
        // 小数位の違いだけでは変更にしない
        this.subtotal = same(this.subtotal, h.subtotal());
        this.tax = same(this.tax, h.tax());
        this.total = same(this.total, h.total());
        this.note = h.note();
        // 変わらない集合は置き換えない（変更なしの保存で修改历史・更新信息を増やさない）
        if (!this.lines.equals(lines)) {
            this.lines.clear();
            this.lines.addAll(lines);
        }
        if (!this.fileIds.equals(fileIds)) {
            this.fileIds.clear();
            this.fileIds.addAll(fileIds);
        }
    }

    /** 確定（買掛金に計上） */
    public void confirm(Instant at, UUID by) {
        this.status = SupplierBillStatus.CONFIRMED;
        this.confirmedAt = at;
        this.confirmedBy = by;
    }

    /** 支払済み額を設定する（SupplierPaymentService が消込から計算した値） */
    public void applyPaid(BigDecimal paid) {
        this.paidAmount = same(this.paidAmount, paid);
    }

    public BigDecimal getPaidAmount() {
        return paidAmount;
    }

    /** 残高（合計 − 支払済み額） */
    public BigDecimal balance() {
        return total.subtract(paidAmount);
    }

    /** 確定を取り消して下書きに戻す */
    public void reopen() {
        this.status = SupplierBillStatus.DRAFT;
        this.confirmedAt = null;
        this.confirmedBy = null;
    }

    private static BigDecimal same(BigDecimal current, BigDecimal value) {
        return current != null && current.compareTo(value) == 0 ? current : value;
    }

    public UUID getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public String getNumber() {
        return number;
    }

    public UUID getPurchaseOrderId() {
        return purchaseOrderId;
    }

    public UUID getPartnerId() {
        return partnerId;
    }

    public LocalDate getBillingMonth() {
        return billingMonth;
    }

    public LocalDate getBillDate() {
        return billDate;
    }

    public String getSupplierInvoiceNo() {
        return supplierInvoiceNo;
    }

    public LocalDate getDueDate() {
        return dueDate;
    }

    public SupplierBillStatus getStatus() {
        return status;
    }

    public Currency getCurrency() {
        return currency;
    }

    public TaxRounding getTaxRounding() {
        return taxRounding;
    }

    public BigDecimal getSubtotal() {
        return subtotal;
    }

    public BigDecimal getTax() {
        return tax;
    }

    public BigDecimal getTotal() {
        return total;
    }

    public String getNote() {
        return note;
    }

    public Instant getConfirmedAt() {
        return confirmedAt;
    }

    public UUID getConfirmedBy() {
        return confirmedBy;
    }

    public List<SupplierBillLine> getLines() {
        return List.copyOf(lines);
    }

    public List<UUID> getFileIds() {
        return List.copyOf(fileIds);
    }
}
