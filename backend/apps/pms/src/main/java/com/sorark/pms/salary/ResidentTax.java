package com.sorark.pms.salary;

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
import java.time.YearMonth;
import java.util.Currency;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 住民税（特別徴収税額通知書）。年度 = 6 月〜翌年 5 月、6 月分と 7 月以降の毎月分（通知書の記載どおり） */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("residentTax")
@Table(name = "employee_resident_tax")
public class ResidentTax extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, updatable = false)
    private UUID employeeId;

    @Column(nullable = false)
    private int fiscalYear;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal juneAmount;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal monthlyAmount;

    @Column(nullable = false, length = 3)
    private Currency currency;

    @Column(length = 500)
    private String note;

    protected ResidentTax() {}

    public ResidentTax(
            UUID employeeId,
            int fiscalYear,
            BigDecimal juneAmount,
            BigDecimal monthlyAmount,
            Currency currency,
            String note) {
        this.employeeId = employeeId;
        update(fiscalYear, juneAmount, monthlyAmount, currency, note);
    }

    public void update(
            int fiscalYear, BigDecimal juneAmount, BigDecimal monthlyAmount, Currency currency, String note) {
        this.fiscalYear = fiscalYear;
        this.juneAmount = juneAmount;
        this.monthlyAmount = monthlyAmount;
        this.currency = currency;
        this.note = note;
    }

    /** 住民税の年度（6 月始まり） */
    public static int fiscalYearOf(YearMonth month) {
        return month.getMonthValue() >= 6 ? month.getYear() : month.getYear() - 1;
    }

    /** その月に控除する額（年度外は null） */
    public BigDecimal amountFor(YearMonth month) {
        if (fiscalYearOf(month) != fiscalYear) return null;
        return month.getMonthValue() == 6 ? juneAmount : monthlyAmount;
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

    public int getFiscalYear() {
        return fiscalYear;
    }

    public BigDecimal getJuneAmount() {
        return juneAmount;
    }

    public BigDecimal getMonthlyAmount() {
        return monthlyAmount;
    }

    public Currency getCurrency() {
        return currency;
    }

    public String getNote() {
        return note;
    }
}
