package com.sorark.pms.payroll;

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
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/**
 * 給与計算の料率・基準。適用開始月（勤務月）から次の設定の前月まで有効。
 *
 * <p>社会保険料率は労使合計の %（被保険者負担 = 標準報酬月額 × 料率 ÷ 2）、雇用保険料率は被保険者負担分の %。
 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("payrollRate")
@Table(name = "payroll_rate")
public class PayrollRate extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false)
    private LocalDate startMonth;

    /** 健康保険（介護保険を除く） */
    @Column(nullable = false, precision = 6, scale = 3)
    private BigDecimal healthRate;

    /** 介護保険（40 歳以上 65 歳未満） */
    @Column(nullable = false, precision = 6, scale = 3)
    private BigDecimal careRate;

    @Column(nullable = false, precision = 6, scale = 3)
    private BigDecimal pensionRate;

    /** 子ども・子育て支援金（健康保険の標準報酬月額に掛ける） */
    @Column(nullable = false, precision = 6, scale = 3)
    private BigDecimal childRate;

    /** 雇用保険（被保険者負担分） */
    @Column(nullable = false, precision = 6, scale = 3)
    private BigDecimal employmentRate;

    /** 月平均所定労働時間（割増賃金の時間単価 = 基礎額 ÷ この時間） */
    @Column(nullable = false, precision = 6, scale = 2)
    private BigDecimal monthlyHours;

    @Column(nullable = false, precision = 4, scale = 2)
    private BigDecimal overtimePremium;

    @Column(nullable = false, precision = 4, scale = 2)
    private BigDecimal holidayPremium;

    @Column(length = 500)
    private String note;

    protected PayrollRate() {}

    public PayrollRate(Values v) {
        update(v);
    }

    public record Values(
            LocalDate startMonth,
            BigDecimal healthRate,
            BigDecimal careRate,
            BigDecimal pensionRate,
            BigDecimal childRate,
            BigDecimal employmentRate,
            BigDecimal monthlyHours,
            BigDecimal overtimePremium,
            BigDecimal holidayPremium,
            String note) {}

    public void update(Values v) {
        this.startMonth = v.startMonth();
        this.healthRate = v.healthRate();
        this.careRate = v.careRate();
        this.pensionRate = v.pensionRate();
        this.childRate = v.childRate();
        this.employmentRate = v.employmentRate();
        this.monthlyHours = v.monthlyHours();
        this.overtimePremium = v.overtimePremium();
        this.holidayPremium = v.holidayPremium();
        this.note = v.note();
    }

    public UUID getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public LocalDate getStartMonth() {
        return startMonth;
    }

    public BigDecimal getHealthRate() {
        return healthRate;
    }

    public BigDecimal getCareRate() {
        return careRate;
    }

    public BigDecimal getPensionRate() {
        return pensionRate;
    }

    public BigDecimal getChildRate() {
        return childRate;
    }

    public BigDecimal getEmploymentRate() {
        return employmentRate;
    }

    public BigDecimal getMonthlyHours() {
        return monthlyHours;
    }

    public BigDecimal getOvertimePremium() {
        return overtimePremium;
    }

    public BigDecimal getHolidayPremium() {
        return holidayPremium;
    }

    public String getNote() {
        return note;
    }
}
