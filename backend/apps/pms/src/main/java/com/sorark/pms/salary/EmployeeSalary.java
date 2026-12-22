package com.sorark.pms.salary;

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

/**
 * 給与マスタ：社員の月給の設定。適用開始月から次の設定の前月まで有効。正社員・契約社員だけ。
 *
 * <p>固定残業：月の総作業時間が {@code includedHours} 以内なら残業代は {@code fixedOvertimePay} に含まれ、 超えた時間だけ割増賃金を支払う（労基法上、固定残業代の金額と時間を明示する）。
 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("salary")
@Table(name = "employee_salary")
public class EmployeeSalary extends AuditableEntity {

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
    private BigDecimal baseSalary;

    @Column(nullable = false, length = 3)
    private Currency currency;

    @ElementCollection
    @CollectionTable(name = "employee_salary_allowance", joinColumns = @JoinColumn(name = "salary_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<SalaryAllowance> allowances = new ArrayList<>();

    /** 固定残業に含まれる月の総作業時間（例：200 時間）。固定残業なしは空 */
    @Column(precision = 6, scale = 2)
    private BigDecimal includedHours;

    @Column(precision = 15, scale = 2)
    private BigDecimal fixedOvertimePay;

    /** 管理監督者（労働基準法 41 条 2 号）：残業代・休日出勤の割増を支払わない。固定残業とは併用しない */
    @Column(nullable = false)
    private boolean managerial;

    /** 健康保険・厚生年金に加入 */
    @Column(nullable = false)
    private boolean socialInsurance;

    /** 健康保険の標準報酬月額 */
    @Column(precision = 15, scale = 2)
    private BigDecimal healthStandard;

    /** 厚生年金の標準報酬月額 */
    @Column(precision = 15, scale = 2)
    private BigDecimal pensionStandard;

    @Column(nullable = false)
    private boolean employmentInsurance;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private TaxColumn taxColumn;

    /** 扶養親族等の数（源泉徴収税額表の列） */
    @Column(nullable = false)
    private int dependents;

    @Column(length = 500)
    private String note;

    protected EmployeeSalary() {}

    public EmployeeSalary(UUID employeeId, Values values) {
        this.employeeId = employeeId;
        update(values);
    }

    /** 設定値（Service で検査済み） */
    public record Values(
            LocalDate startMonth,
            BigDecimal baseSalary,
            Currency currency,
            List<SalaryAllowance> allowances,
            BigDecimal includedHours,
            BigDecimal fixedOvertimePay,
            boolean managerial,
            boolean socialInsurance,
            BigDecimal healthStandard,
            BigDecimal pensionStandard,
            boolean employmentInsurance,
            TaxColumn taxColumn,
            int dependents,
            String note) {}

    public void update(Values v) {
        this.startMonth = v.startMonth();
        this.baseSalary = v.baseSalary();
        this.currency = v.currency();
        this.allowances.clear();
        this.allowances.addAll(v.allowances());
        this.includedHours = v.includedHours();
        this.fixedOvertimePay = v.fixedOvertimePay();
        this.managerial = v.managerial();
        this.socialInsurance = v.socialInsurance();
        this.healthStandard = v.healthStandard();
        this.pensionStandard = v.pensionStandard();
        this.employmentInsurance = v.employmentInsurance();
        this.taxColumn = v.taxColumn();
        this.dependents = v.dependents();
        this.note = v.note();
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

    public BigDecimal getBaseSalary() {
        return baseSalary;
    }

    public Currency getCurrency() {
        return currency;
    }

    public List<SalaryAllowance> getAllowances() {
        return List.copyOf(allowances);
    }

    public BigDecimal getIncludedHours() {
        return includedHours;
    }

    public BigDecimal getFixedOvertimePay() {
        return fixedOvertimePay;
    }

    public boolean isManagerial() {
        return managerial;
    }

    public boolean isSocialInsurance() {
        return socialInsurance;
    }

    public BigDecimal getHealthStandard() {
        return healthStandard;
    }

    public BigDecimal getPensionStandard() {
        return pensionStandard;
    }

    public boolean isEmploymentInsurance() {
        return employmentInsurance;
    }

    public TaxColumn getTaxColumn() {
        return taxColumn;
    }

    public int getDependents() {
        return dependents;
    }

    public String getNote() {
        return note;
    }
}
