package com.sorark.pms.payroll;

import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Currency;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 給与明細（給与計算 × 社員）。計算の根拠（時間・日数・時間単価）、明細行、合計 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("payslip")
@Table(name = "payslip")
public class Payslip extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, updatable = false)
    private UUID runId;

    @Column(nullable = false, updatable = false)
    private UUID employeeId;

    @Column(nullable = false)
    private UUID salaryId;

    @Column(nullable = false, length = 3)
    private Currency currency;

    @Column(nullable = false, precision = 7, scale = 2)
    private BigDecimal workHours;

    @Column(nullable = false, precision = 7, scale = 2)
    private BigDecimal overtimeHours;

    @Column(nullable = false, precision = 7, scale = 2)
    private BigDecimal holidayHours;

    @Column(nullable = false, precision = 5, scale = 1)
    private BigDecimal absenceDays;

    @Column(nullable = false)
    private int scheduledDays;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal hourlyUnit;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal gross;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal taxable;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal deductions;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal net;

    @Column(length = 200)
    private String warnings;

    @Column(nullable = false)
    private boolean adjusted;

    @ElementCollection
    @CollectionTable(name = "payslip_line", joinColumns = @JoinColumn(name = "payslip_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<PayslipLine> lines = new ArrayList<>();

    protected Payslip() {}

    public Payslip(UUID runId, UUID employeeId) {
        this.runId = runId;
        this.employeeId = employeeId;
    }

    /** 計算結果で置き換える（自動計算に戻る） */
    public void apply(PayrollCalculator.Result r) {
        this.salaryId = r.salaryId();
        this.currency = r.currency();
        this.workHours = r.workHours();
        this.overtimeHours = r.overtimeHours();
        this.holidayHours = r.holidayHours();
        this.absenceDays = r.absenceDays();
        this.scheduledDays = r.scheduledDays();
        this.hourlyUnit = r.hourlyUnit();
        this.warnings = r.warnings().isEmpty() ? null : String.join(",", r.warnings());
        this.adjusted = false;
        replaceLines(r.lines());
    }

    /** 人事の修正（明細行の置き換え） */
    public void adjust(List<PayslipLine> lines) {
        this.adjusted = true;
        replaceLines(lines);
    }

    private void replaceLines(List<PayslipLine> lines) {
        this.lines.clear();
        this.lines.addAll(lines);
        var totals = PayrollCalculator.totals(lines);
        this.gross = totals.gross();
        this.taxable = totals.taxable();
        this.deductions = totals.deductions();
        this.net = totals.net();
    }

    public UUID getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public UUID getRunId() {
        return runId;
    }

    public UUID getEmployeeId() {
        return employeeId;
    }

    public UUID getSalaryId() {
        return salaryId;
    }

    public Currency getCurrency() {
        return currency;
    }

    public BigDecimal getWorkHours() {
        return workHours;
    }

    public BigDecimal getOvertimeHours() {
        return overtimeHours;
    }

    public BigDecimal getHolidayHours() {
        return holidayHours;
    }

    public BigDecimal getAbsenceDays() {
        return absenceDays;
    }

    public int getScheduledDays() {
        return scheduledDays;
    }

    public BigDecimal getHourlyUnit() {
        return hourlyUnit;
    }

    public BigDecimal getGross() {
        return gross;
    }

    public BigDecimal getTaxable() {
        return taxable;
    }

    public BigDecimal getDeductions() {
        return deductions;
    }

    public BigDecimal getNet() {
        return net;
    }

    public List<String> getWarnings() {
        return warnings == null ? List.of() : Arrays.asList(warnings.split(","));
    }

    public boolean isAdjusted() {
        return adjusted;
    }

    public List<PayslipLine> getLines() {
        return List.copyOf(lines);
    }
}
