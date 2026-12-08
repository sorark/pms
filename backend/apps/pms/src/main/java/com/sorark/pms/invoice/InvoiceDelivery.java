package com.sorark.pms.invoice;

import com.sorark.raku.system.audit.AuditableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/** 請求書の送付記録。メール送信は後台任务（jobId）で送り、郵送・手渡しは手動で記録する。追加のみ */
@Entity
@Table(name = "invoice_delivery")
public class InvoiceDelivery extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(nullable = false, updatable = false)
    private UUID invoiceId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private DeliveryMethod method;

    @Column(nullable = false)
    private LocalDate deliveredOn;

    @Column(length = 2600)
    private String toAddresses;

    @Column(length = 2600)
    private String ccAddresses;

    @Column(length = 200)
    private String subject;

    private UUID jobId;

    @Column(length = 500)
    private String note;

    protected InvoiceDelivery() {}

    /** メール送信 */
    static InvoiceDelivery mail(
            UUID invoiceId, LocalDate on, List<String> to, List<String> cc, String subject, UUID jobId) {
        var d = new InvoiceDelivery();
        d.invoiceId = invoiceId;
        d.method = DeliveryMethod.MAIL;
        d.deliveredOn = on;
        d.toAddresses = String.join(",", to);
        d.ccAddresses = cc.isEmpty() ? null : String.join(",", cc);
        d.subject = subject;
        d.jobId = jobId;
        return d;
    }

    /** 郵送・手渡しなどの手動記録 */
    static InvoiceDelivery manual(UUID invoiceId, DeliveryMethod method, LocalDate on, String note) {
        if (method == DeliveryMethod.MAIL) throw new IllegalArgumentException("mail is sent by the system");
        var d = new InvoiceDelivery();
        d.invoiceId = invoiceId;
        d.method = method;
        d.deliveredOn = on;
        d.note = note;
        return d;
    }

    public UUID getId() {
        return id;
    }

    public UUID getInvoiceId() {
        return invoiceId;
    }

    public DeliveryMethod getMethod() {
        return method;
    }

    public LocalDate getDeliveredOn() {
        return deliveredOn;
    }

    public List<String> getTo() {
        return split(toAddresses);
    }

    public List<String> getCc() {
        return split(ccAddresses);
    }

    public String getSubject() {
        return subject;
    }

    public UUID getJobId() {
        return jobId;
    }

    public String getNote() {
        return note;
    }

    private static List<String> split(String s) {
        return s == null || s.isEmpty() ? List.of() : Arrays.asList(s.split(","));
    }
}
