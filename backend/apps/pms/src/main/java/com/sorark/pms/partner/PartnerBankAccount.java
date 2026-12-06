package com.sorark.pms.partner;

import com.sorark.pms.employee.BankAccountDtos.BankAccountRequest;
import com.sorark.pms.employee.BankAccountType;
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

/** 取引先の振込口座（支払先、一社一口座）。修改历史的对象种类为 partnerBankAccount。 */
@Entity
@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")
@Audited("partnerBankAccount")
@Table(name = "partner_bank_account")
public class PartnerBankAccount extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Version
    private long version;

    @Column(nullable = false, updatable = false)
    private UUID partnerId;

    @Column(nullable = false, length = 4)
    private String bankCode;

    @Column(nullable = false, length = 50)
    private String bankName;

    @Column(nullable = false, length = 3)
    private String branchCode;

    @Column(nullable = false, length = 50)
    private String branchName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private BankAccountType accountType;

    @Column(nullable = false, length = 7)
    private String accountNumber;

    @Column(nullable = false, length = 40)
    private String accountHolder;

    protected PartnerBankAccount() {}

    public PartnerBankAccount(UUID partnerId, BankAccountRequest r) {
        this.partnerId = partnerId;
        update(r);
    }

    /** r 为 normalized() 后、名称をマスタに合わせた请求 */
    public void update(BankAccountRequest r) {
        this.bankCode = r.bankCode();
        this.bankName = r.bankName();
        this.branchCode = r.branchCode();
        this.branchName = r.branchName();
        this.accountType = r.accountType();
        this.accountNumber = r.accountNumber();
        this.accountHolder = r.accountHolder();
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

    public String getBankCode() {
        return bankCode;
    }

    public String getBankName() {
        return bankName;
    }

    public String getBranchCode() {
        return branchCode;
    }

    public String getBranchName() {
        return branchName;
    }

    public BankAccountType getAccountType() {
        return accountType;
    }

    public String getAccountNumber() {
        return accountNumber;
    }

    public String getAccountHolder() {
        return accountHolder;
    }
}
