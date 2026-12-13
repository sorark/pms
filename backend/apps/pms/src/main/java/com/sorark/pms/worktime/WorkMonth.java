package com.sorark.pms.worktime;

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
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/**
 * 作業表（社員 × 対象月）。本人（または代理入力の担当）が日ごとの作業時間を入力し、提出して承認されると変更できなくなる
 * （承認者が差し戻すと再び入力できる）。
 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("workMonth")
@Table(name = "work_month")
public class WorkMonth extends AuditableEntity {

    /** 未確定（入力中・承認中・差し戻し）/ 承認済み */
    public enum Status {
        OPEN,
        APPROVED
    }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, updatable = false)
    private UUID employeeId;

    /** 対象月（月初日） */
    @Column(nullable = false, updatable = false)
    private LocalDate month;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.OPEN;

    @Column(nullable = false, precision = 6, scale = 2)
    private BigDecimal totalHours = BigDecimal.ZERO.setScale(2);

    private Instant approvedAt;

    private UUID approvedBy;

    @ElementCollection
    @CollectionTable(name = "work_entry", joinColumns = @JoinColumn(name = "month_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<WorkEntry> entries = new ArrayList<>();

    /** 添付（作業報告書など） */
    @ElementCollection
    @CollectionTable(name = "work_month_file", joinColumns = @JoinColumn(name = "month_id"))
    @OrderColumn(name = "sort_order")
    @Column(name = "file_id")
    @BatchSize(size = 100)
    private List<UUID> fileIds = new ArrayList<>();

    protected WorkMonth() {}

    public WorkMonth(UUID employeeId, LocalDate month) {
        this.employeeId = employeeId;
        this.month = month;
    }

    /** 明細を入れ替える（検査・計算済み、日付・開始時刻の順） */
    void replaceEntries(List<WorkEntry> entries, BigDecimal totalHours) {
        this.entries.clear();
        this.entries.addAll(entries);
        this.totalHours = totalHours;
    }

    void replaceFiles(List<UUID> fileIds) {
        this.fileIds.clear();
        this.fileIds.addAll(fileIds);
    }

    void approve(Instant at, UUID by) {
        this.status = Status.APPROVED;
        this.approvedAt = at;
        this.approvedBy = by;
    }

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

    public UUID getEmployeeId() {
        return employeeId;
    }

    public LocalDate getMonth() {
        return month;
    }

    public Status getStatus() {
        return status;
    }

    public BigDecimal getTotalHours() {
        return totalHours;
    }

    public Instant getApprovedAt() {
        return approvedAt;
    }

    public UUID getApprovedBy() {
        return approvedBy;
    }

    public List<WorkEntry> getEntries() {
        return List.copyOf(entries);
    }

    public List<UUID> getFileIds() {
        return List.copyOf(fileIds);
    }
}
