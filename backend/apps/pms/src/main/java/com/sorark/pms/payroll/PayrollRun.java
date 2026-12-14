package com.sorark.pms.payroll;

import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Locale;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 毎月の給与計算（勤務月ごと 1 件）。下書きの間は再計算・修正でき、確定後は変更できない */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("payrollRun")
@Table(name = "payroll_run")
public class PayrollRun extends AuditableEntity {

    public enum Status {
        DRAFT,
        CONFIRMED;

        @com.fasterxml.jackson.annotation.JsonValue
        public String value() {
            return name().toLowerCase(Locale.ROOT);
        }

        @com.fasterxml.jackson.annotation.JsonCreator
        public static Status from(String value) {
            return valueOf(value.toUpperCase(Locale.ROOT));
        }
    }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    /** 勤務月（月初日） */
    @Column(nullable = false, updatable = false)
    private LocalDate month;

    @Column(nullable = false)
    private LocalDate payDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.DRAFT;

    private Instant confirmedAt;

    private UUID confirmedBy;

    @Column(length = 500)
    private String note;

    protected PayrollRun() {}

    public PayrollRun(LocalDate month, LocalDate payDate, String note) {
        this.month = month;
        this.payDate = payDate;
        this.note = note;
    }

    public void update(LocalDate payDate, String note) {
        this.payDate = payDate;
        this.note = note;
    }

    public void confirm(UUID userId, Instant now) {
        this.status = Status.CONFIRMED;
        this.confirmedBy = userId;
        this.confirmedAt = now;
    }

    public void reopen() {
        this.status = Status.DRAFT;
        this.confirmedBy = null;
        this.confirmedAt = null;
    }

    /** 下書きか（再計算・修正できる） */
    public boolean isDraft() {
        return status == Status.DRAFT;
    }

    public UUID getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public LocalDate getMonth() {
        return month;
    }

    public LocalDate getPayDate() {
        return payDate;
    }

    public Status getStatus() {
        return status;
    }

    public Instant getConfirmedAt() {
        return confirmedAt;
    }

    public UUID getConfirmedBy() {
        return confirmedBy;
    }

    public String getNote() {
        return note;
    }
}
