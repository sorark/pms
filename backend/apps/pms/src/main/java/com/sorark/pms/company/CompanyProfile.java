package com.sorark.pms.company;

import com.sorark.raku.system.audit.AuditableEntity;
import com.sorark.raku.system.audit.Audited;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/** 自社情報（一行のみ、ID は 1）。請求書の発行者として記載する。 */
@Entity
@Audited("company")
@Table(name = "company_profile")
public class CompanyProfile extends AuditableEntity {

    public static final int ID = 1;

    @Id
    private Integer id;

    @Version
    private long version;

    @Column(nullable = false, length = 200)
    private String name;

    @Column(length = 14)
    private String invoiceNumber;

    @Column(length = 8)
    private String postalCode;

    @Column(length = 300)
    private String address;

    @Column(length = 20)
    private String phone;

    /** ホームページ（メールの署名などに使う） */
    @Column(length = 200)
    private String url;

    /** 請求書送付メールの件名・本文テンプレート（空は既定の文面） */
    @Column(length = 200)
    private String mailSubject;

    @Column(length = 4000)
    private String mailBody;

    /** 振込元（全銀 総合振込データ）。未設定は null */
    @Embedded
    private PayerAccount payer;

    /** 先方負担の取引先に振り込むとき差し引く振込手数料の既定額（既定の通貨）。未設定は null */
    @Column(precision = 15, scale = 2)
    private BigDecimal transferFee;

    @ElementCollection
    @CollectionTable(name = "company_bank_account", joinColumns = @JoinColumn(name = "company_id"))
    @OrderColumn(name = "sort_order")
    private List<CompanyBankAccount> bankAccounts = new ArrayList<>();

    protected CompanyProfile() {}

    public CompanyProfile(
            String name,
            String invoiceNumber,
            String postalCode,
            String address,
            String phone,
            String url,
            List<CompanyBankAccount> bankAccounts) {
        this.id = ID;
        update(name, invoiceNumber, postalCode, address, phone, url, bankAccounts);
    }

    public void update(
            String name,
            String invoiceNumber,
            String postalCode,
            String address,
            String phone,
            String url,
            List<CompanyBankAccount> bankAccounts) {
        this.name = name;
        this.invoiceNumber = invoiceNumber;
        this.postalCode = postalCode;
        this.address = address;
        this.phone = phone;
        this.url = url;
        // 変わらない集合は置き換えない（修改历史を増やさない）
        if (!this.bankAccounts.equals(bankAccounts)) {
            this.bankAccounts.clear();
            this.bankAccounts.addAll(bankAccounts);
        }
    }

    /** 振込元と振込手数料の既定額 */
    public void updatePayment(PayerAccount payer, BigDecimal transferFee) {
        this.payer = payer;
        this.transferFee =
                this.transferFee != null && transferFee != null && this.transferFee.compareTo(transferFee) == 0
                        ? this.transferFee
                        : transferFee;
    }

    public void updateMailTemplate(String mailSubject, String mailBody) {
        this.mailSubject = mailSubject;
        this.mailBody = mailBody;
    }

    public Integer getId() {
        return id;
    }

    public long getVersion() {
        return version;
    }

    public String getName() {
        return name;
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

    public String getUrl() {
        return url;
    }

    public String getMailSubject() {
        return mailSubject;
    }

    public String getMailBody() {
        return mailBody;
    }

    public PayerAccount getPayer() {
        return payer;
    }

    public BigDecimal getTransferFee() {
        return transferFee;
    }

    public List<CompanyBankAccount> getBankAccounts() {
        return List.copyOf(bankAccounts);
    }
}
