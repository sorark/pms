package com.sorark.pms.invoice;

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
 * 請求書。下書きは自由に編集・削除でき（確定申請の承認中は不可）、承認されると確定（発行）して番号（S2026-0001）を採番して宛名を写し、以後は変更できない。
 * 誤りがあれば取消して作り直す（取消した請求書と番号は残す）。
 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("invoice")
@Table(name = "invoice")
public class Invoice extends AuditableEntity {

    /** 請求書の内容（明細以外）。Service で検査・計算した値。billingMonth は月初日 */
    public record Header(
            UUID partnerId,
            UUID contactId,
            UUID orderId,
            String title,
            LocalDate billingMonth,
            LocalDate invoiceDate,
            LocalDate dueDate,
            Currency currency,
            BigDecimal subtotal,
            BigDecimal tax,
            BigDecimal total,
            String note) {}

    /** 確定時の宛名 */
    public record BillTo(String name, String postalCode, String address, String contact) {}

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(length = 20)
    private String number;

    @Column(nullable = false)
    private UUID partnerId;

    private UUID contactId;

    private UUID orderId;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(nullable = false)
    private LocalDate billingMonth;

    @Column(nullable = false)
    private LocalDate invoiceDate;

    @Column(nullable = false)
    private LocalDate dueDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private InvoiceStatus status;

    @Column(nullable = false, length = 3)
    private Currency currency;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal subtotal;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal tax;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal total;

    @Column(length = 1000)
    private String note;

    @Column(length = 200)
    private String billToName;

    @Column(length = 8)
    private String billToPostalCode;

    @Column(length = 300)
    private String billToAddress;

    @Column(length = 100)
    private String billToContact;

    private Instant issuedAt;

    private UUID issuedBy;

    /**
     * 確定時に生成した PDF（文件模块の文件 ID）。送付した原本として再生成しない。
     * 派生データなので版本号を進めない（確定直後に開いた画面の取消・入金などを妨げない）
     */
    @AuditIgnore
    @OptimisticLock(excluded = true)
    private UUID pdfFileId;

    /** 督促（期限超過の通知）をした日時。1 枚につき 1 回。派生データなので版本号を進めない */
    @AuditIgnore
    @OptimisticLock(excluded = true)
    private Instant dunnedAt;

    @Column(length = 500)
    private String cancelReason;

    private Instant cancelledAt;

    private UUID cancelledBy;

    /** 入金済み額（消込額 + 振込手数料の合計）。入金の登録・変更で再計算し、請求書の編集とは競合させない */
    @AuditIgnore
    @OptimisticLock(excluded = true)
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal paidAmount = BigDecimal.ZERO.setScale(2);

    @ElementCollection
    @CollectionTable(name = "invoice_line", joinColumns = @JoinColumn(name = "invoice_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<InvoiceLine> lines = new ArrayList<>();

    protected Invoice() {}

    public Invoice(Header header, List<InvoiceLine> lines) {
        this.status = InvoiceStatus.DRAFT;
        update(header, lines);
    }

    /** 下書きの内容を変更する（状態の検査は Service） */
    public void update(Header h, List<InvoiceLine> lines) {
        this.partnerId = h.partnerId();
        this.contactId = h.contactId();
        this.orderId = h.orderId();
        this.title = h.title();
        this.billingMonth = h.billingMonth();
        this.invoiceDate = h.invoiceDate();
        this.dueDate = h.dueDate();
        this.currency = h.currency();
        // 小数位の違いだけでは変更にしない
        this.subtotal = same(this.subtotal, h.subtotal());
        this.tax = same(this.tax, h.tax());
        this.total = same(this.total, h.total());
        this.note = h.note();
        if (!this.lines.equals(lines)) {
            this.lines.clear();
            this.lines.addAll(lines);
        }
    }

    /** 確定（発行）：番号を採番し、宛名を写す */
    public void issue(String number, BillTo billTo, Instant at, UUID by) {
        this.status = InvoiceStatus.ISSUED;
        this.number = number;
        this.billToName = billTo.name();
        this.billToPostalCode = billTo.postalCode();
        this.billToAddress = billTo.address();
        this.billToContact = billTo.contact();
        this.issuedAt = at;
        this.issuedBy = by;
    }

    /** 確定時に生成した PDF を記録する（一度だけ） */
    public void attachPdf(UUID fileId) {
        if (this.pdfFileId != null) throw new IllegalStateException("invoice pdf already attached");
        this.pdfFileId = fileId;
    }

    /** 入金済み額を設定する（PaymentService が消込から計算した値） */
    public void applyPaid(BigDecimal paid) {
        this.paidAmount = same(this.paidAmount, paid);
    }

    /** 取消：理由を残す */
    public void cancel(String reason, Instant at, UUID by) {
        this.status = InvoiceStatus.CANCELLED;
        this.cancelReason = reason;
        this.cancelledAt = at;
        this.cancelledBy = by;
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

    public UUID getPartnerId() {
        return partnerId;
    }

    public UUID getContactId() {
        return contactId;
    }

    public UUID getOrderId() {
        return orderId;
    }

    public String getTitle() {
        return title;
    }

    public LocalDate getBillingMonth() {
        return billingMonth;
    }

    public LocalDate getInvoiceDate() {
        return invoiceDate;
    }

    public LocalDate getDueDate() {
        return dueDate;
    }

    public InvoiceStatus getStatus() {
        return status;
    }

    public Currency getCurrency() {
        return currency;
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

    /** 確定時の宛名（下書きは null） */
    public BillTo getBillTo() {
        return status == InvoiceStatus.DRAFT
                ? null
                : new BillTo(billToName, billToPostalCode, billToAddress, billToContact);
    }

    public Instant getIssuedAt() {
        return issuedAt;
    }

    public UUID getIssuedBy() {
        return issuedBy;
    }

    /** 督促を通知した */
    void markDunned(Instant at) {
        this.dunnedAt = at;
    }

    public Instant getDunnedAt() {
        return dunnedAt;
    }

    public UUID getPdfFileId() {
        return pdfFileId;
    }

    public String getCancelReason() {
        return cancelReason;
    }

    public Instant getCancelledAt() {
        return cancelledAt;
    }

    public UUID getCancelledBy() {
        return cancelledBy;
    }

    public BigDecimal getPaidAmount() {
        return paidAmount;
    }

    public List<InvoiceLine> getLines() {
        return List.copyOf(lines);
    }
}
