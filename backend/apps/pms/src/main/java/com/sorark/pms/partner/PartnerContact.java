package com.sorark.pms.partner;

import com.sorark.pms.partner.PartnerDtos.ContactRequest;
import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 先方担当者。主担当は取引先ごとに一人まで（PartnerService で制御）。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("partnerContact")
@Table(name = "partner_contact")
public class PartnerContact extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, updatable = false)
    private UUID partnerId;

    @Column(nullable = false, length = 50)
    private String name;

    @Column(length = 100)
    private String nameKana;

    @Column(length = 100)
    private String department;

    @Column(length = 50)
    private String title;

    @Column(length = 254)
    private String email;

    @Column(length = 20)
    private String phone;

    @Column(length = 20)
    private String mobile;

    /** 主担当 */
    @Column(name = "is_primary", nullable = false)
    private boolean primary;

    @Column(length = 500)
    private String note;

    protected PartnerContact() {}

    public PartnerContact(UUID partnerId, ContactRequest r) {
        this.partnerId = partnerId;
        update(r);
    }

    /** r 为 normalized() 后的请求 */
    public void update(ContactRequest r) {
        this.name = r.name();
        this.nameKana = r.nameKana();
        this.department = r.department();
        this.title = r.title();
        this.email = r.email();
        this.phone = r.phone();
        this.mobile = r.mobile();
        this.primary = r.primary();
        this.note = r.note();
    }

    /** 他の担当者が主担当になったとき */
    void clearPrimary() {
        this.primary = false;
    }

    public UUID getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public UUID getPartnerId() {
        return partnerId;
    }

    public String getName() {
        return name;
    }

    public String getNameKana() {
        return nameKana;
    }

    public String getDepartment() {
        return department;
    }

    public String getTitle() {
        return title;
    }

    public String getEmail() {
        return email;
    }

    public String getPhone() {
        return phone;
    }

    public String getMobile() {
        return mobile;
    }

    public boolean isPrimary() {
        return primary;
    }

    public String getNote() {
        return note;
    }
}
