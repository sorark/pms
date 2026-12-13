package com.sorark.pms.leave;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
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
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Locale;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 年休の付与。有効期限は付与日から 2 年（期限日の前日まで使える）。自動付与（AUTO）は削除できず、日数だけ調整できる */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("leaveGrant")
@Table(name = "leave_grant")
public class LeaveGrant extends AuditableEntity {

    /** 入社日からの自動付与 / 人事の手動付与 */
    public enum Kind {
        AUTO,
        MANUAL;

        @JsonValue
        public String value() {
            return name().toLowerCase(Locale.ROOT);
        }

        @JsonCreator
        public static Kind from(String value) {
            return valueOf(value.toUpperCase(Locale.ROOT));
        }
    }

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, updatable = false)
    private UUID employeeId;

    @Column(nullable = false)
    private LocalDate grantDate;

    @Column(nullable = false)
    private LocalDate expireDate;

    @Column(nullable = false, precision = 4, scale = 1)
    private BigDecimal days;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20, updatable = false)
    private Kind kind;

    @Column(length = 200)
    private String note;

    protected LeaveGrant() {}

    public LeaveGrant(UUID employeeId, LocalDate grantDate, BigDecimal days, Kind kind, String note) {
        this.employeeId = employeeId;
        this.kind = kind;
        update(grantDate, days, note);
    }

    void update(LocalDate grantDate, BigDecimal days, String note) {
        this.grantDate = grantDate;
        this.expireDate = grantDate.plusYears(2);
        this.days = days;
        this.note = note;
    }

    /** その日に使えるか（付与日 〜 期限日の前日） */
    public boolean validOn(LocalDate date) {
        return !date.isBefore(grantDate) && date.isBefore(expireDate);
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

    public LocalDate getGrantDate() {
        return grantDate;
    }

    public LocalDate getExpireDate() {
        return expireDate;
    }

    public BigDecimal getDays() {
        return days;
    }

    public Kind getKind() {
        return kind;
    }

    public String getNote() {
        return note;
    }
}
