package com.sorark.pms.order;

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

/** 受注。番号は登録時に採番（J2026-0001 形式）し、変更しない。金額は税抜で、明細金額の合計。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("order")
@Table(name = "sales_order")
public class SalesOrder extends AuditableEntity {

    /** 受注の内容（明細・添付以外）。Service で検査・計算した値 */
    public record Header(
            UUID projectId,
            UUID partnerId,
            String title,
            ContractType contractType,
            OrderStatus status,
            LocalDate orderDate,
            LocalDate startDate,
            LocalDate endDate,
            UUID deptId,
            UUID ownerId,
            String customerOrderNo,
            Currency currency,
            BigDecimal amount,
            String note) {

        /**
         * 承認の対象になる内容（顧客・契約形態・期間・通貨・金額）。受注後にこれか明細を変えると見込みに戻り、承認し直す。
         * プロジェクト・件名・部署・担当・受注日・先方注文番号・状態・備考は含まない
         */
        Header essential() {
            return new Header(
                    null,
                    partnerId,
                    null,
                    contractType,
                    null,
                    null,
                    startDate,
                    endDate,
                    null,
                    null,
                    null,
                    currency,
                    amount == null ? null : amount.stripTrailingZeros(),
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

    /** 所属プロジェクト（必須） */
    @Column(nullable = false)
    private UUID projectId;

    @Column(nullable = false)
    private UUID partnerId;

    @Column(nullable = false, length = 200)
    private String title;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ContractType contractType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private OrderStatus status;

    private LocalDate orderDate;

    @Column(nullable = false)
    private LocalDate startDate;

    @Column(nullable = false)
    private LocalDate endDate;

    @Column(nullable = false)
    private UUID deptId;

    @Column(nullable = false)
    private UUID ownerId;

    @Column(length = 50)
    private String customerOrderNo;

    @Column(nullable = false, length = 3)
    private Currency currency;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal amount;

    @Column(length = 1000)
    private String note;

    @ElementCollection
    @CollectionTable(name = "sales_order_line", joinColumns = @JoinColumn(name = "order_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<SalesOrderLine> lines = new ArrayList<>();

    @ElementCollection
    @CollectionTable(name = "sales_order_file", joinColumns = @JoinColumn(name = "order_id"))
    @OrderColumn(name = "sort_order")
    @Column(name = "file_id", nullable = false)
    @BatchSize(size = 100)
    private List<UUID> fileIds = new ArrayList<>();

    protected SalesOrder() {}

    public SalesOrder(String number, Header header, List<SalesOrderLine> lines, List<UUID> fileIds) {
        this.number = number;
        update(header, lines, fileIds);
    }

    public void update(Header h, List<SalesOrderLine> lines, List<UUID> fileIds) {
        this.projectId = h.projectId();
        this.partnerId = h.partnerId();
        this.title = h.title();
        this.contractType = h.contractType();
        this.status = h.status();
        this.orderDate = h.orderDate();
        this.startDate = h.startDate();
        this.endDate = h.endDate();
        this.deptId = h.deptId();
        this.ownerId = h.ownerId();
        this.customerOrderNo = h.customerOrderNo();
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

    /** 現在の内容 */
    public Header header() {
        return new Header(
                projectId,
                partnerId,
                title,
                contractType,
                status,
                orderDate,
                startDate,
                endDate,
                deptId,
                ownerId,
                customerOrderNo,
                currency,
                amount,
                note);
    }

    /** 承認されたとき：受注にする。受注日が空なら承認日 */
    public void approve(LocalDate approvedOn) {
        this.status = OrderStatus.ORDERED;
        if (this.orderDate == null) this.orderDate = approvedOn;
    }

    public UUID getId() {
        return id;
    }

    public UUID getProjectId() {
        return projectId;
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

    public String getTitle() {
        return title;
    }

    public ContractType getContractType() {
        return contractType;
    }

    public OrderStatus getStatus() {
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

    public String getCustomerOrderNo() {
        return customerOrderNo;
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

    public List<SalesOrderLine> getLines() {
        return List.copyOf(lines);
    }

    public List<UUID> getFileIds() {
        return List.copyOf(fileIds);
    }
}
