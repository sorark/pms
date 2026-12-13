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
import java.time.LocalTime;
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

    /** 残業（標準作業時間の外の作業）・休日出勤の合計 */
    @Column(nullable = false, precision = 6, scale = 2)
    private BigDecimal overtimeHours = BigDecimal.ZERO.setScale(2);

    @Column(nullable = false, precision = 6, scale = 2)
    private BigDecimal holidayHours = BigDecimal.ZERO.setScale(2);

    /** 休暇の日数（半休は 0.5） */
    @Column(nullable = false, precision = 4, scale = 1)
    private BigDecimal leaveDays = BigDecimal.ZERO.setScale(1);

    /** 標準作業時間（この時間外の作業が残業）。案件ごとに違うので作業表ごとに設定する */
    @Column(nullable = false)
    private LocalTime standardStart = DEFAULT_START;

    @Column(nullable = false)
    private LocalTime standardEnd = DEFAULT_END;

    private Instant approvedAt;

    private UUID approvedBy;

    @ElementCollection
    @CollectionTable(name = "work_entry", joinColumns = @JoinColumn(name = "month_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<WorkEntry> entries = new ArrayList<>();

    /** 休憩時間帯（開始時刻の順） */
    @ElementCollection
    @CollectionTable(name = "work_month_break", joinColumns = @JoinColumn(name = "month_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<WorkBreak> breaks = new ArrayList<>(DEFAULT_BREAKS);

    /** 添付（作業報告書など） */
    @ElementCollection
    @CollectionTable(name = "work_month_file", joinColumns = @JoinColumn(name = "month_id"))
    @OrderColumn(name = "sort_order")
    @Column(name = "file_id")
    @BatchSize(size = 100)
    private List<UUID> fileIds = new ArrayList<>();

    static final LocalTime DEFAULT_START = LocalTime.of(9, 0);
    static final LocalTime DEFAULT_END = LocalTime.of(18, 0);
    static final List<WorkBreak> DEFAULT_BREAKS = List.of(new WorkBreak(LocalTime.of(12, 0), LocalTime.of(13, 0)));

    protected WorkMonth() {}

    public WorkMonth(UUID employeeId, LocalDate month) {
        this.employeeId = employeeId;
        this.month = month;
    }

    /** 標準作業時間・休憩時間帯を変える（明細の再計算は呼び出し側） */
    void setStandard(LocalTime start, LocalTime end, List<WorkBreak> breaks) {
        this.standardStart = start;
        this.standardEnd = end;
        this.breaks.clear();
        this.breaks.addAll(breaks);
    }

    /** 明細を入れ替える（検査・計算済み、日付・開始時刻の順）。合計もここで計算する */
    void replaceEntries(List<WorkEntry> entries) {
        this.entries.clear();
        this.entries.addAll(entries);
        this.totalHours = sum(entries.stream().map(WorkEntry::hours).toList());
        this.overtimeHours = sum(entries.stream().map(WorkEntry::overtimeHours).toList());
        this.holidayHours = sum(entries.stream().map(WorkEntry::holidayHours).toList());
        this.leaveDays = entries.stream()
                .map(e -> e.category().leaveDays())
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(1);
    }

    private static BigDecimal sum(List<BigDecimal> values) {
        return values.stream().reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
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

    public BigDecimal getOvertimeHours() {
        return overtimeHours;
    }

    public BigDecimal getHolidayHours() {
        return holidayHours;
    }

    public BigDecimal getLeaveDays() {
        return leaveDays;
    }

    public LocalTime getStandardStart() {
        return standardStart;
    }

    public LocalTime getStandardEnd() {
        return standardEnd;
    }

    public List<WorkBreak> getBreaks() {
        return List.copyOf(breaks);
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
