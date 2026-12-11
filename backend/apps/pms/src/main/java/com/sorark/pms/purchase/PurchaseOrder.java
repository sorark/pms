package com.sorark.pms.purchase;

import com.sorark.pms.order.ContractType;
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

/** 発注。番号は登録時に採番（H2026-0001 形式）し、変更しない。金額は税抜で、明細金額の合計。対応する受注は一つまで。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("purchase")
@Table(name = "purchase_order")
public class PurchaseOrder extends AuditableEntity {

    /** 発注の内容（明細・添付以外）。Service で検査・計算した値 */
    public record Header(
            UUID partnerId,
            UUID salesOrderId,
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
            String note) {}

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, length = 20, updatable = false)
    private String number;

    @Column(nullable = false)
    private UUID partnerId;

    private UUID salesOrderId;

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

    @Column(length = 1000)
    private String note;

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
        this.salesOrderId = h.salesOrderId();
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
