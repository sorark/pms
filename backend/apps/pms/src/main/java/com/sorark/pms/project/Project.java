package com.sorark.pms.project;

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
import java.util.Currency;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** プロジェクト（案件）。受注の上位で、番号は登録時に採番（P2026-0001 形式）し、変更しない。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("project")
@Table(name = "project")
public class Project extends AuditableEntity {

    /** 番号以外の内容（Service で検査した値） */
    public record Content(
            String name,
            ProjectType type,
            ProjectStatus status,
            UUID partnerId,
            UUID deptId,
            UUID managerId,
            LocalDate startDate,
            LocalDate endDate,
            String note) {}

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, length = 20, updatable = false)
    private String number;

    @Column(nullable = false, length = 200)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ProjectType type;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ProjectStatus status;

    private UUID partnerId;

    @Column(nullable = false)
    private UUID deptId;

    @Column(nullable = false)
    private UUID managerId;

    @Column(nullable = false)
    private LocalDate startDate;

    private LocalDate endDate;

    @Column(length = 1000)
    private String note;

    /** 予算（プロジェクト全体で 1 つ。未設定は null）：売上・原価（税抜）・工数（時間） */
    @Column(precision = 15, scale = 2)
    private BigDecimal budgetSales;

    @Column(precision = 15, scale = 2)
    private BigDecimal budgetCost;

    @Column(precision = 9, scale = 2)
    private BigDecimal budgetHours;

    @Column(length = 3)
    private Currency budgetCurrency;

    protected Project() {}

    public Project(String number, Content c) {
        this.number = number;
        update(c);
    }

    public void update(Content c) {
        this.name = c.name();
        this.type = c.type();
        this.status = c.status();
        this.partnerId = c.partnerId();
        this.deptId = c.deptId();
        this.managerId = c.managerId();
        this.startDate = c.startDate();
        this.endDate = c.endDate();
        this.note = c.note();
    }

    public void updateBudget(BigDecimal sales, BigDecimal cost, BigDecimal hours, Currency currency) {
        this.budgetSales = sales;
        this.budgetCost = cost;
        this.budgetHours = hours;
        this.budgetCurrency = sales == null && cost == null ? null : currency;
    }

    public UUID getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public String getNumber() {
        return number;
    }

    public String getName() {
        return name;
    }

    public ProjectType getType() {
        return type;
    }

    public ProjectStatus getStatus() {
        return status;
    }

    public UUID getPartnerId() {
        return partnerId;
    }

    public UUID getDeptId() {
        return deptId;
    }

    public UUID getManagerId() {
        return managerId;
    }

    public LocalDate getStartDate() {
        return startDate;
    }

    public LocalDate getEndDate() {
        return endDate;
    }

    public String getNote() {
        return note;
    }

    public BigDecimal getBudgetSales() {
        return budgetSales;
    }

    public BigDecimal getBudgetCost() {
        return budgetCost;
    }

    public BigDecimal getBudgetHours() {
        return budgetHours;
    }

    public Currency getBudgetCurrency() {
        return budgetCurrency;
    }
}
