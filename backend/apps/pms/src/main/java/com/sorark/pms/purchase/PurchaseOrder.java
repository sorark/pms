package com.sorark.pms.purchase;

import com.sorark.pms.order.ContractType;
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
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 発注。番号は登録時に採番（H2026-0001 形式）し、変更しない。金額は税抜で、明細金額の合計。対応する受注は一つまで。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("purchase")
@Table(name = "purchase_order")
public class PurchaseOrder extends AuditableEntity {

    /** 発注の内容（明細・添付以外）。Service で検査・計算した値 */
    public record Header(
            UUID partnerId,
            UUID contactId,
            UUID salesOrderId,
            UUID projectId,
            String title,
            ContractType contractType,
            PurchaseStatus status,
            LocalDate orderDate,
            LocalDate startDate,
            LocalDate endDate,
            UUID deptId,
            UUID ownerId,
            Currency currency,
            BigDecimal amount,
            Integer closingDay,
            Integer paymentMonth,
            Integer paymentDay,
            String note) {

        /** 注文書に載る内容（発注先・件名・期間・通貨・金額・支払条件）。プロジェクト・部署・担当者・状態・備考は含まない */
        Header essential() {
            return new Header(
                    partnerId,
                    contactId,
                    salesOrderId,
                    null,
                    title,
                    contractType,
                    null,
                    null,
                    startDate,
                    endDate,
                    null,
                    null,
                    currency,
                    amount == null ? null : amount.stripTrailingZeros(),
                    closingDay,
                    paymentMonth,
                    paymentDay,
                    null);
        }
    }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, length = 20, updatable = false)
    private String number;

    @Column(nullable = false)
    private UUID partnerId;

    private UUID contactId;

    private UUID salesOrderId;

    /** プロジェクト（受注があれば受注のプロジェクト。受注のプロジェクトが変わると一緒に変わる） */
    @Column(name = "project_id")
    private UUID projectId;

    @Column(nullable = false, length = 200)
    private String title;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ContractType contractType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PurchaseStatus status;

    private LocalDate orderDate;

    @Column(nullable = false)
    private LocalDate startDate;

    @Column(nullable = false)
    private LocalDate endDate;

    @Column(nullable = false)
    private UUID deptId;

    @Column(nullable = false)
    private UUID ownerId;

    @Column(nullable = false, length = 3)
    private Currency currency;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal amount;

    private Integer closingDay;

    private Integer paymentMonth;

    private Integer paymentDay;

    @Column(length = 1000)
    private String note;

    /** 承認されて発注済みになった時刻と申請者（注文書の発行者） */
    @AuditIgnore
    private Instant orderedAt;

    @AuditIgnore
    private UUID orderedBy;

    /** 承認時に作った注文書 PDF（送付した原本） */
    @AuditIgnore
    private UUID pdfFileId;

    @ElementCollection
    @CollectionTable(name = "purchase_order_line", joinColumns = @JoinColumn(name = "order_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<PurchaseOrderLine> lines = new ArrayList<>();

    @ElementCollection
    @CollectionTable(name = "purchase_order_file", joinColumns = @JoinColumn(name = "order_id"))
    @OrderColumn(name = "sort_order")
    @Column(name = "file_id", nullable = false)
    @BatchSize(size = 100)
    private List<UUID> fileIds = new ArrayList<>();

    protected PurchaseOrder() {}

    public PurchaseOrder(String number, Header header, List<PurchaseOrderLine> lines, List<UUID> fileIds) {
        this.number = number;
        update(header, lines, fileIds);
    }

    public void update(Header h, List<PurchaseOrderLine> lines, List<UUID> fileIds) {
        this.partnerId = h.partnerId();
        this.contactId = h.contactId();
        this.salesOrderId = h.salesOrderId();
        this.projectId = h.projectId();
        this.title = h.title();
        this.contractType = h.contractType();
        this.status = h.status();
        this.orderDate = h.orderDate();
        this.startDate = h.startDate();
        this.endDate = h.endDate();
        this.deptId = h.deptId();
        this.ownerId = h.ownerId();
        this.currency = h.currency();
        // 小数位の違い（1000 と 1000.00）だけでは変更にしない
        if (this.amount == null || this.amount.compareTo(h.amount()) != 0) this.amount = h.amount();
        this.closingDay = h.closingDay();
        this.paymentMonth = h.paymentMonth();
        this.paymentDay = h.paymentDay();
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

    /** 現在の内容（明細・添付以外） */
    public Header header() {
        return new Header(
                partnerId,
                contactId,
                salesOrderId,
                projectId,
                title,
                contractType,
                status,
                orderDate,
                startDate,
                endDate,
                deptId,
                ownerId,
                currency,
                amount,
                closingDay,
                paymentMonth,
                paymentDay,
                note);
    }

    /** 承認：発注済みにし、発注日（承認日）と申請者を記録する */
    void approve(LocalDate on, Instant at, UUID applicant) {
        this.status = PurchaseStatus.ORDERED;
        this.orderDate = on;
        this.orderedAt = at;
        this.orderedBy = applicant;
    }

    /** 受注のプロジェクトが変わったとき（受注の更新から呼ぶ） */
    public void moveProject(UUID projectId) {
        this.projectId = projectId;
    }

    public UUID getProjectId() {
        return projectId;
    }

    void attachPdf(UUID fileId) {
        this.pdfFileId = fileId;
    }

    public UUID getContactId() {
        return contactId;
    }

    public Integer getClosingDay() {
        return closingDay;
    }

    public Integer getPaymentMonth() {
        return paymentMonth;
    }

    public Integer getPaymentDay() {
        return paymentDay;
    }

    public Instant getOrderedAt() {
        return orderedAt;
    }

    public UUID getOrderedBy() {
        return orderedBy;
    }

    public UUID getPdfFileId() {
        return pdfFileId;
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

    public UUID getSalesOrderId() {
        return salesOrderId;
    }

    public String getTitle() {
        return title;
    }

    public ContractType getContractType() {
        return contractType;
    }

    public PurchaseStatus getStatus() {
        return status;
    }

    public LocalDate getOrderDate() {
        return orderDate;
    }

    public LocalDate getStartDate() {
        return startDate;
    }

    public LocalDate getEndDate() {
        return endDate;
    }

    public UUID getDeptId() {
        return deptId;
    }

    public UUID getOwnerId() {
        return ownerId;
    }

    public Currency getCurrency() {
        return currency;
    }

    public BigDecimal getAmount() {
        return amount;
    }

    public String getNote() {
        return note;
    }

    public List<PurchaseOrderLine> getLines() {
        return List.copyOf(lines);
    }

    public List<UUID> getFileIds() {
        return List.copyOf(fileIds);
    }
}
