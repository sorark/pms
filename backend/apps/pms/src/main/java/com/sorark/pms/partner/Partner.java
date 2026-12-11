package com.sorark.pms.partner;

import com.sorark.pms.partner.PartnerDtos.PartnerRequest;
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
import java.util.UUID;
import org.hibernate.annotations.SoftDelete;
import org.hibernate.annotations.SoftDeleteType;

/** 取引先（顧客・協力会社）。コードは登録時に自動採番（T001 形式）し、変更しない。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("partner")
@Table(name = "partner")
public class Partner extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, length = 20, updatable = false)
    private String code;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(nullable = false, length = 200)
    private String nameKana;

    @Column(length = 50)
    private String shortName;

    @Column(length = 200)
    private String nameEn;

    @Column(length = 50)
    private String shortNameEn;

    /** 顧客 */
    @Column(name = "is_customer", nullable = false)
    private boolean customer;

    /** 協力会社 */
    @Column(name = "is_supplier", nullable = false)
    private boolean supplier;

    @Column(length = 50)
    private String representative;

    @Column(length = 13)
    private String corporateNumber;

    @Column(length = 14)
    private String invoiceNumber;

    @Column(length = 8)
    private String postalCode;

    @Column(length = 200)
    private String address;

    @Column(length = 20)
    private String phone;

    @Column(length = 20)
    private String fax;

    @Column(length = 200)
    private String url;

    /** 締日（31 = 末日） */
    private Integer closingDay;

    /** 支払月（0 当月 / 1 翌月 / 2 翌々月 / 3 3ヶ月後） */
    private Integer paymentMonth;

    /** 支払日（31 = 末日） */
    private Integer paymentDay;

    /** 振込手数料の負担（支払時） */
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private TransferFeeBearer transferFeeBearer = TransferFeeBearer.OURS;

    /** 自社担当（社員） */
    private UUID ownerId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private PartnerStatus status;

    @Column(length = 1000)
    private String note;

    protected Partner() {}

    public Partner(String code, PartnerRequest r) {
        this.code = code;
        update(r);
    }

    /** r 为 normalized() 后的请求 */
    public void update(PartnerRequest r) {
        this.name = r.name();
        this.nameKana = r.nameKana();
        this.shortName = r.shortName();
        this.nameEn = r.nameEn();
        this.shortNameEn = r.shortNameEn();
        this.customer = r.customer();
        this.supplier = r.supplier();
        this.representative = r.representative();
        this.corporateNumber = r.corporateNumber();
        this.invoiceNumber = r.invoiceNumber();
        this.postalCode = r.postalCode();
        this.address = r.address();
        this.phone = r.phone();
        this.fax = r.fax();
        this.url = r.url();
        this.closingDay = r.closingDay();
        this.paymentMonth = r.paymentMonth();
        this.paymentDay = r.paymentDay();
        this.transferFeeBearer = r.transferFeeBearer() == null ? TransferFeeBearer.OURS : r.transferFeeBearer();
        this.ownerId = r.ownerId();
        this.status = r.status();
        this.note = r.note();
    }

    public UUID getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public String getCode() {
        return code;
    }

    public String getName() {
        return name;
    }

    public String getNameKana() {
        return nameKana;
    }

    public String getShortName() {
        return shortName;
    }

    public String getNameEn() {
        return nameEn;
    }

    public String getShortNameEn() {
        return shortNameEn;
    }

    public boolean isCustomer() {
        return customer;
    }

    public boolean isSupplier() {
        return supplier;
    }

    public String getRepresentative() {
        return representative;
    }

    public String getCorporateNumber() {
        return corporateNumber;
    }

    public String getInvoiceNumber() {
        return invoiceNumber;
    }

    public String getPostalCode() {
        return postalCode;
    }

    public String getAddress() {
        return address;
    }

    public String getPhone() {
        return phone;
    }

    public String getFax() {
        return fax;
    }

    public String getUrl() {
        return url;
    }

    public Integer getClosingDay() {
        return closingDay;
    }

    public Integer getPaymentMonth() {
        return paymentMonth;
    }

    public Integer getPaymentDay() {
        return paymentDay;
    }

    public UUID getOwnerId() {
        return ownerId;
    }

    public TransferFeeBearer getTransferFeeBearer() {
        return transferFeeBearer;
    }

    public PartnerStatus getStatus() {
        return status;
    }

    public String getNote() {
        return note;
    }
}
