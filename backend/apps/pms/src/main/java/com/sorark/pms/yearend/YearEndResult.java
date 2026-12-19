package com.sorark.pms.yearend;

import com.sorark.raku.system.audit.AuditableEntity;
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
import java.util.Currency;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 年税額の計算結果（12 月に支給する給与の明細 1 件に 1 件。給与の計算で作り直す） */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Table(name = "year_end_result")
public class YearEndResult extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, updatable = false)
    private UUID payslipId;

    @Column(nullable = false, updatable = false)
    private UUID runId;

    @Column(nullable = false, updatable = false)
    private UUID employeeId;

    @Column(nullable = false, updatable = false)
    private UUID declarationId;

    @Column(nullable = false, updatable = false)
    private long declarationVersion;

    @Column(nullable = false, updatable = false)
    private int year;

    @Column(nullable = false, length = 3, updatable = false)
    private Currency currency;

    @Enumerated(EnumType.STRING)
    @Column(length = 30, updatable = false)
    private YearEndCalculator.Excluded excluded;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal salary;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal salaryIncome;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal incomeAdjustment;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal adjustedIncome;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal totalIncome;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal socialInsurance;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal lifeInsurance;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal earthquakeInsurance;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal spouseDeduction;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal specificRelative;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal dependentDeduction;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal disabilityDeduction;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal widowDeduction;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal workingStudentDeduction;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal basicDeduction;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal deductionTotal;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal taxableIncome;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal computedTax;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal housingLoanCredit;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal incomeTax;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal annualTax;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal withheldTax;

    @Column(nullable = false, precision = 15, scale = 2, updatable = false)
    private BigDecimal difference;

    protected YearEndResult() {}

    public YearEndResult(UUID payslipId, UUID runId, YearEndDeclaration declaration, YearEndCalculator.Result r) {
        this.payslipId = payslipId;
        this.runId = runId;
        this.employeeId = declaration.getEmployeeId();
        this.declarationId = declaration.getId();
        this.declarationVersion = declaration.getVersion();
        this.year = declaration.getYear();
        this.currency = YearEndDeclaration.JPY;
        this.excluded = r.excluded();
        this.salary = yen(r.salary());
        this.salaryIncome = yen(r.salaryIncome());
        this.incomeAdjustment = yen(r.incomeAdjustment());
        this.adjustedIncome = yen(r.adjustedIncome());
        this.totalIncome = yen(r.totalIncome());
        this.socialInsurance = yen(r.socialInsurance());
        this.lifeInsurance = yen(r.lifeInsurance());
        this.earthquakeInsurance = yen(r.earthquakeInsurance());
        this.spouseDeduction = yen(r.spouse());
        this.specificRelative = yen(r.specificRelative());
        this.dependentDeduction = yen(r.dependent());
        this.disabilityDeduction = yen(r.disability());
        this.widowDeduction = yen(r.widow());
        this.workingStudentDeduction = yen(r.workingStudent());
        this.basicDeduction = yen(r.basic());
        this.deductionTotal = yen(r.deductionTotal());
        this.taxableIncome = yen(r.taxableIncome());
        this.computedTax = yen(r.computedTax());
        this.housingLoanCredit = yen(r.housingLoanCredit());
        this.incomeTax = yen(r.incomeTax());
        this.annualTax = yen(r.annualTax());
        this.withheldTax = yen(r.withheldTax());
        this.difference = yen(r.difference());
    }

    private static BigDecimal yen(long value) {
        return BigDecimal.valueOf(value).setScale(2);
    }

    public UUID getId() {
        return id;
    }

    public UUID getPayslipId() {
        return payslipId;
    }

    public UUID getRunId() {
        return runId;
    }

    public UUID getEmployeeId() {
        return employeeId;
    }

    public UUID getDeclarationId() {
        return declarationId;
    }

    public long getDeclarationVersion() {
        return declarationVersion;
    }

    public int getYear() {
        return year;
    }

    public Currency getCurrency() {
        return currency;
    }

    public YearEndCalculator.Excluded getExcluded() {
        return excluded;
    }

    public BigDecimal getSalary() {
        return salary;
    }

    public BigDecimal getSalaryIncome() {
        return salaryIncome;
    }

    public BigDecimal getIncomeAdjustment() {
        return incomeAdjustment;
    }

    public BigDecimal getAdjustedIncome() {
        return adjustedIncome;
    }

    public BigDecimal getTotalIncome() {
        return totalIncome;
    }

    public BigDecimal getSocialInsurance() {
        return socialInsurance;
    }

    public BigDecimal getLifeInsurance() {
        return lifeInsurance;
    }

    public BigDecimal getEarthquakeInsurance() {
        return earthquakeInsurance;
    }

    public BigDecimal getSpouseDeduction() {
        return spouseDeduction;
    }

    public BigDecimal getSpecificRelative() {
        return specificRelative;
    }

    public BigDecimal getDependentDeduction() {
        return dependentDeduction;
    }

    public BigDecimal getDisabilityDeduction() {
        return disabilityDeduction;
    }

    public BigDecimal getWidowDeduction() {
        return widowDeduction;
    }

    public BigDecimal getWorkingStudentDeduction() {
        return workingStudentDeduction;
    }

    public BigDecimal getBasicDeduction() {
        return basicDeduction;
    }

    public BigDecimal getDeductionTotal() {
        return deductionTotal;
    }

    public BigDecimal getTaxableIncome() {
        return taxableIncome;
    }

    public BigDecimal getComputedTax() {
        return computedTax;
    }

    public BigDecimal getHousingLoanCredit() {
        return housingLoanCredit;
    }

    public BigDecimal getIncomeTax() {
        return incomeTax;
    }

    public BigDecimal getAnnualTax() {
        return annualTax;
    }

    public BigDecimal getWithheldTax() {
        return withheldTax;
    }

    public BigDecimal getDifference() {
        return difference;
    }
}
