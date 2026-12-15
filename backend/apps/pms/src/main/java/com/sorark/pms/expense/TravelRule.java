package com.sorark.pms.expense;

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
 * 旅費規程：日当（日帰り・宿泊）と宿泊費の上限（1 泊）。適用開始月から次の設定の前月まで有効。金額は既定の通貨。
 * 日当が空のときはその日当を申請できない。宿泊費の上限は超えても保存でき、画面で注意を表示する
 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("travelRule")
@Table(name = "travel_rule")
public class TravelRule extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false)
    private LocalDate startMonth;

    @Column(precision = 15, scale = 2)
    private BigDecimal perDiemDay;

    @Column(precision = 15, scale = 2)
    private BigDecimal perDiemStay;

    @Column(precision = 15, scale = 2)
    private BigDecimal lodgingLimit;

    @Column(length = 500)
    private String note;

    protected TravelRule() {}

    public TravelRule(Values v) {
        update(v);
    }

    public record Values(
            LocalDate startMonth,
            BigDecimal perDiemDay,
            BigDecimal perDiemStay,
            BigDecimal lodgingLimit,
            String note) {}

    public void update(Values v) {
        this.startMonth = v.startMonth();
        this.perDiemDay = v.perDiemDay();
        this.perDiemStay = v.perDiemStay();
        this.lodgingLimit = v.lodgingLimit();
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

    public BigDecimal getPerDiemDay() {
        return perDiemDay;
    }

    public BigDecimal getPerDiemStay() {
        return perDiemStay;
    }

    public BigDecimal getLodgingLimit() {
        return lodgingLimit;
    }

    public String getNote() {
        return note;
    }
}
