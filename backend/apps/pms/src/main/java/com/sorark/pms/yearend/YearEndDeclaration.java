package com.sorark.pms.yearend;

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
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/**
 * 年末調整の申告（社員 × 年）。本人（または人事の代理入力）が扶養親族・保険料・前職などを入力して提出し、人事が承認すると確定する
 * （確定後は変更できない。人事が差し戻すと再び入力できる）。金額は円
 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("yearEnd")
@Table(name = "year_end_declaration")
public class YearEndDeclaration extends AuditableEntity {

    /** 入力中（未提出・承認中・差し戻し）/ 確定 */
    public enum Status {
        OPEN,
        CONFIRMED
    }

    /** 金額の初期値（列の小数位） */
    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(2);

    /** 年末調整は日本の所得税なので円 */
    public static final Currency JPY = Currency.getInstance("JPY");

    /** 申告する値（状態・明細・添付以外） */
    public record Values(
            Disability selfDisability,
            WidowStatus widow,
            boolean workingStudent,
            BigDecimal otherIncome,
            BigDecimal lifeNewGeneral,
            BigDecimal lifeOldGeneral,
            BigDecimal lifeCareMedical,
            BigDecimal lifeNewPension,
            BigDecimal lifeOldPension,
            BigDecimal earthquake,
            BigDecimal oldLongTerm,
            BigDecimal socialInsurance,
            BigDecimal smallBusiness,
            BigDecimal prevPayment,
            BigDecimal prevSocialInsurance,
            BigDecimal prevTax,
            BigDecimal housingLoanCredit,
            String prevCompany,
            String note) {}

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, updatable = false)
    private UUID employeeId;

    @Column(nullable = false, updatable = false)
    private int year;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Status status = Status.OPEN;

    @Column(nullable = false, length = 3)
    private Currency currency = JPY;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Disability selfDisability = Disability.NONE;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private WidowStatus widow = WidowStatus.NONE;

    @Column(nullable = false)
    private boolean workingStudent;

    /** 給与以外の所得の見積額 */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal otherIncome = ZERO;

    /** 一般の生命保険料（新） */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal lifeNewGeneral = ZERO;

    /** 一般の生命保険料（旧） */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal lifeOldGeneral = ZERO;

    /** 介護医療保険料 */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal lifeCareMedical = ZERO;

    /** 個人年金保険料（新） */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal lifeNewPension = ZERO;

    /** 個人年金保険料（旧） */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal lifeOldPension = ZERO;

    /** 地震保険料 */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal earthquake = ZERO;

    /** 旧長期損害保険料 */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal oldLongTerm = ZERO;

    /** 本人が支払った社会保険料 */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal socialInsurance = ZERO;

    /** 小規模企業共済等掛金 */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal smallBusiness = ZERO;

    /** 前職の支払金額 */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal prevPayment = ZERO;

    /** 前職の社会保険料 */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal prevSocialInsurance = ZERO;

    /** 前職の源泉徴収税額 */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal prevTax = ZERO;

    /** 住宅借入金等特別控除額 */
    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal housingLoanCredit = ZERO;

    @Column(length = 100)
    private String prevCompany;

    @Column(length = 500)
    private String note;

    private Instant confirmedAt;

    private UUID confirmedBy;

    @ElementCollection
    @CollectionTable(name = "year_end_dependent", joinColumns = @JoinColumn(name = "declaration_id"))
    @OrderColumn(name = "sort_order")
    @BatchSize(size = 100)
    private List<YearEndDependent> dependents = new ArrayList<>();

    /** 添付（保険料控除証明書・前職の源泉徴収票など） */
    @ElementCollection
    @CollectionTable(name = "year_end_declaration_file", joinColumns = @JoinColumn(name = "declaration_id"))
    @OrderColumn(name = "sort_order")
    @Column(name = "file_id")
    @BatchSize(size = 100)
    private List<UUID> fileIds = new ArrayList<>();

    protected YearEndDeclaration() {}

    public YearEndDeclaration(UUID employeeId, int year) {
        this.employeeId = employeeId;
        this.year = year;
    }

    /** 申告の内容を入れ替える（検査は呼び出し側）。fileIds が null のときは添付を変えない */
    void update(Values v, List<YearEndDependent> dependents, List<UUID> fileIds) {
        this.selfDisability = v.selfDisability();
        this.widow = v.widow();
        this.workingStudent = v.workingStudent();
        this.otherIncome = v.otherIncome();
        this.lifeNewGeneral = v.lifeNewGeneral();
        this.lifeOldGeneral = v.lifeOldGeneral();
        this.lifeCareMedical = v.lifeCareMedical();
        this.lifeNewPension = v.lifeNewPension();
        this.lifeOldPension = v.lifeOldPension();
        this.earthquake = v.earthquake();
        this.oldLongTerm = v.oldLongTerm();
        this.socialInsurance = v.socialInsurance();
        this.smallBusiness = v.smallBusiness();
        this.prevPayment = v.prevPayment();
        this.prevSocialInsurance = v.prevSocialInsurance();
        this.prevTax = v.prevTax();
        this.housingLoanCredit = v.housingLoanCredit();
        this.prevCompany = v.prevCompany();
        this.note = v.note();
        this.dependents.clear();
        this.dependents.addAll(dependents);
        if (fileIds != null) {
            this.fileIds.clear();
            this.fileIds.addAll(fileIds);
        }
    }

    void confirm(Instant at, UUID by) {
        this.status = Status.CONFIRMED;
        this.confirmedAt = at;
        this.confirmedBy = by;
    }

    /** 確定を取り消して入力中に戻す（人事の差し戻し） */
    void reopen() {
        this.status = Status.OPEN;
        this.confirmedAt = null;
        this.confirmedBy = null;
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

    public int getYear() {
        return year;
    }

    public Status getStatus() {
        return status;
    }

    public Currency getCurrency() {
        return currency;
    }

    public Disability getSelfDisability() {
        return selfDisability;
    }

    public WidowStatus getWidow() {
        return widow;
    }

    public boolean isWorkingStudent() {
        return workingStudent;
    }

    public BigDecimal getOtherIncome() {
        return otherIncome;
    }

    public BigDecimal getLifeNewGeneral() {
        return lifeNewGeneral;
    }

    public BigDecimal getLifeOldGeneral() {
        return lifeOldGeneral;
    }

    public BigDecimal getLifeCareMedical() {
        return lifeCareMedical;
    }

    public BigDecimal getLifeNewPension() {
        return lifeNewPension;
    }

    public BigDecimal getLifeOldPension() {
        return lifeOldPension;
    }

    public BigDecimal getEarthquake() {
        return earthquake;
    }

    public BigDecimal getOldLongTerm() {
        return oldLongTerm;
    }

    public BigDecimal getSocialInsurance() {
        return socialInsurance;
    }

    public BigDecimal getSmallBusiness() {
        return smallBusiness;
    }

    public BigDecimal getPrevPayment() {
        return prevPayment;
    }

    public BigDecimal getPrevSocialInsurance() {
        return prevSocialInsurance;
    }

    public BigDecimal getPrevTax() {
        return prevTax;
    }

    public BigDecimal getHousingLoanCredit() {
        return housingLoanCredit;
    }

    public String getPrevCompany() {
        return prevCompany;
    }

    public String getNote() {
        return note;
    }

    public Instant getConfirmedAt() {
        return confirmedAt;
    }

    public UUID getConfirmedBy() {
        return confirmedBy;
    }

    public List<YearEndDependent> getDependents() {
        return dependents;
    }

    public List<UUID> getFileIds() {
        return fileIds;
    }
}
