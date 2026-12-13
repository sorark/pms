package com.sorark.pms.costrate;

import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Currency;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 社員の原価単価（時間単価）。適用開始月から次の単価の前月まで有効。正社員・契約社員だけ。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("costRate")
@Table(name = "employee_cost_rate")
public class EmployeeCostRate extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, updatable = false)
    private UUID employeeId;

    /** 適用開始月（月初日） */
    @Column(nullable = false)
    private LocalDate startMonth;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal hourlyRate;

    @Column(nullable = false, length = 3)
    private Currency currency;

    @Column(length = 500)
    private String note;

    protected EmployeeCostRate() {}

    public EmployeeCostRate(
            UUID employeeId, LocalDate startMonth, BigDecimal hourlyRate, Currency currency, String note) {
        this.employeeId = employeeId;
        update(startMonth, hourlyRate, currency, note);
    }

    public void update(LocalDate startMonth, BigDecimal hourlyRate, Currency currency, String note) {
        this.startMonth = startMonth;
        this.hourlyRate = hourlyRate;
        this.currency = currency;
        this.note = note;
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

    public LocalDate getStartMonth() {
        return startMonth;
    }

    public BigDecimal getHourlyRate() {
        return hourlyRate;
    }

    public Currency getCurrency() {
        return currency;
    }

    public String getNote() {
        return note;
    }
}
