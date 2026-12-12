package com.sorark.pms.expense;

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
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/**
 * 経費精算（社員が立て替えた経費）。本人が入力・申請し、承認されると変更できない。経理が内容を確認して確定する
 * （経理は確認前に差し戻せる）。支払は第 2 阶段。
 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("expense")
@Table(name = "expense_claim")
public class ExpenseClaim extends AuditableEntity {

    /** 入力中（未申請・承認中・差し戻し・却下）/ 承認済み / 経理確認済み */
    public enum Status {
        OPEN,
        APPROVED,
        CONFIRMED
    }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, updatable = false, length = 20)
    private String number;

    @Column(nullable = false, updatable = false)
    private UUID employeeId;

    @Column(nullable = false, length = 100)
    private String title;

    @Column(nullable = false, length = 3)
    private Currency currency;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal totalAmount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.OPEN;

    @Column(length = 500)
    private String note;

    private Instant approvedAt;

    private UUID approvedBy;

    private Instant confirmedAt;

    private UUID confirmedBy;

    @ElementCollection
    @CollectionTable(name = "expense_line", joinColumns = @JoinColumn(name = "claim_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<ExpenseLine> lines = new ArrayList<>();

    @ElementCollection
    @CollectionTable(name = "expense_claim_file", joinColumns = @JoinColumn(name = "claim_id"))
    @OrderColumn(name = "sort_order")
    @Column(name = "file_id")
    @BatchSize(size = 100)
    private List<UUID> fileIds = new ArrayList<>();

    protected ExpenseClaim() {}

    public ExpenseClaim(String number, UUID employeeId) {
        this.number = number;
        this.employeeId = employeeId;
    }

    /** 内容を入れ替える（検査・合計の計算済み） */
    void update(
            String title,
            Currency currency,
            String note,
            List<ExpenseLine> lines,
            BigDecimal totalAmount,
            List<UUID> fileIds) {
        this.title = title;
        this.currency = currency;
        this.note = note;
        this.lines.clear();
        this.lines.addAll(lines);
        this.totalAmount = totalAmount;
        this.fileIds.clear();
        this.fileIds.addAll(fileIds);
    }

    void approve(Instant at, UUID by) {
        this.status = Status.APPROVED;
        this.approvedAt = at;
        this.approvedBy = by;
    }

    void confirm(Instant at, UUID by) {
        this.status = Status.CONFIRMED;
        this.confirmedAt = at;
        this.confirmedBy = by;
    }

    /** 経理が差し戻す：入力中に戻し、承認からやり直す */
    void reopen() {
        this.status = Status.OPEN;
        this.approvedAt = null;
        this.approvedBy = null;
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

    public UUID getEmployeeId() {
        return employeeId;
    }

    public String getTitle() {
        return title;
    }

    public Currency getCurrency() {
        return currency;
    }

    public BigDecimal getTotalAmount() {
        return totalAmount;
    }

    public Status getStatus() {
        return status;
    }

    public String getNote() {
        return note;
    }

    public Instant getApprovedAt() {
        return approvedAt;
    }

    public UUID getApprovedBy() {
        return approvedBy;
    }

    public Instant getConfirmedAt() {
        return confirmedAt;
    }

    public UUID getConfirmedBy() {
        return confirmedBy;
    }

    public List<ExpenseLine> getLines() {
        return List.copyOf(lines);
    }

    public List<UUID> getFileIds() {
        return List.copyOf(fileIds);
    }
}
