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
import java.util.Currency;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/**
 * 導入前の給与支払実績：システムを年の途中から使うとき、それ以前にその年に支払った給与（支給日ごと）。年末調整の年の給与・社会保険料・徴収税額と源泉徴収票の合計に含める。
 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("priorPayment")
@Table(name = "payroll_prior_payment")
public class PriorPayment extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false)
    private UUID employeeId;

    @Column(nullable = false)
    private LocalDate payDate;

    /** 課税支給額（非課税の通勤手当などを除く） */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal taxable;

    /** 社会保険料等（本人負担） */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal socialInsurance;

    /** 源泉徴収した所得税 */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal incomeTax;

    @Column(nullable = false, length = 3)
    private Currency currency;

    @Column(length = 500)
    private String note;

    protected PriorPayment() {}

    public PriorPayment(UUID employeeId, Values values) {
        this.employeeId = employeeId;
        update(values);
    }

    /** 設定値（Service で検査済み） */
    public record Values(
            LocalDate payDate,
            BigDecimal taxable,
            BigDecimal socialInsurance,
            BigDecimal incomeTax,
            Currency currency,
            String note) {}

    public void update(Values v) {
        this.payDate = v.payDate();
        this.taxable = v.taxable();
        this.socialInsurance = v.socialInsurance();
        this.incomeTax = v.incomeTax();
        this.currency = v.currency();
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

    public LocalDate getPayDate() {
        return payDate;
    }

    public BigDecimal getTaxable() {
        return taxable;
    }

    public BigDecimal getSocialInsurance() {
        return socialInsurance;
    }

    public BigDecimal getIncomeTax() {
        return incomeTax;
    }

    public Currency getCurrency() {
        return currency;
    }

    public String getNote() {
        return note;
    }
}
