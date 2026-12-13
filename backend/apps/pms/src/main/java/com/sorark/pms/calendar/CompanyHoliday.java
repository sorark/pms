package com.sorark.pms.calendar;

import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.LocalDate;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 会社カレンダーの休日（土日以外：祝日・年末年始・夏季休暇など）。土日は登録しなくても休日。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("holiday")
@Table(name = "company_holiday")
public class CompanyHoliday extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(name = "holiday_date", nullable = false)
    private LocalDate date;

    @Column(nullable = false, length = 50)
    private String name;

    protected CompanyHoliday() {}

    public CompanyHoliday(LocalDate date, String name) {
        update(date, name);
    }

    public void update(LocalDate date, String name) {
        this.date = date;
        this.name = name;
    }

    public UUID getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public LocalDate getDate() {
        return date;
    }

    public String getName() {
        return name;
    }
}
