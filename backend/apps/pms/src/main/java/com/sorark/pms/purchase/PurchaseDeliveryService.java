package com.sorark.pms.purchase;

import com.sorark.pms.company.CompanyService;
import com.sorark.pms.company.MailTemplates;
import com.sorark.pms.invoice.DeliveryMethod;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.DeliveryRecordRequest;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.InvoiceDeliveryResponse;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.InvoiceMailRequest;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.MailDraft;
import com.sorark.pms.partner.PartnerContact;
import com.sorark.pms.partner.PartnerContactRepository;
import com.sorark.pms.pdf.PdfTable;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.job.Job;
import com.sorark.raku.system.job.JobDtos.JobResponse;
import com.sorark.raku.system.job.JobRepository;
import com.sorark.raku.system.mail.MailRequest;
import com.sorark.raku.system.mail.MailService;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.raku.system.user.UserNames;
import java.time.Clock;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 注文書の送付：承認済み（発注済み・完了）の発注の注文書を PDF 添付のメールで送る（後台任务）、郵送・手渡しを記録する。
 * 送付記録・メール送信画面は請求書と同じ形（DTO は共通）。
 */
@Service
@Transactional(readOnly = true)
public class PurchaseDeliveryService {

    static final String SUBJECT = "【注文書送付】{件名}（{発注番号}）";

    static final String BODY = """
            {発注先}
            {担当者} 様

            いつもお世話になっております。{自社名}でございます。

            {件名}の注文書を添付にてお送りいたします。
            ご確認のほど、よろしくお願いいたします。

            発注番号：{発注番号}
            発注金額：{発注金額}（税抜）
            期間：{期間}

            ──────────────────────
            {自社名}
            {送信者部署}　{送信者}
            〒{郵便番号}　{住所}
            TEL：{送信者電話}
            Mail：{送信者メール}
            {ホームページ}
            ──────────────────────""";

    private final PurchaseService purchases;
    private final PurchaseDeliveryRepository repository;
    private final PartnerContactRepository contacts;
    private final CompanyService company;
    private final MailTemplates templates;
    private final SysUserRepository users;
    private final MailService mail;
    private final JobRepository jobs;
    private final UserNames userNames;
    private final RakuSystemProperties system;
    private final Clock clock;

    public PurchaseDeliveryService(
            PurchaseService purchases,
            PurchaseDeliveryRepository repository,
            PartnerContactRepository contacts,
            CompanyService company,
            MailTemplates templates,
            SysUserRepository users,
            MailService mail,
            JobRepository jobs,
            UserNames userNames,
            RakuSystemProperties system,
            Clock clock) {
        this.purchases = purchases;
        this.repository = repository;
        this.contacts = contacts;
        this.company = company;
        this.templates = templates;
        this.users = users;
        this.mail = mail;
        this.jobs = jobs;
        this.userNames = userNames;
        this.system = system;
        this.clock = clock;
    }

    /** メール送信画面の初期値：宛先は注文書の先方担当者、CC は送信する本人 */
    @Transactional
    public MailDraft mailDraft(UUID id) {
        var order = deliverable(id);
        var c = company.get();
        var contact = Optional.ofNullable(order.contactId()).flatMap(contacts::findById);
        var values = placeholders(order, contact.map(PartnerContact::getName).orElse(null), c.name());
        values.putAll(templates.signature(c));
        var subject = fill(SUBJECT, values);
        return new MailDraft(
                contact.map(PartnerContact::getEmail).filter(Objects::nonNull).stream()
                        .toList(),
                currentUserEmail().stream().toList(),
                subject.length() > 200 ? subject.substring(0, 200) : subject,
                fill(BODY, values),
                purchases.storedPdf(id).filename());
    }

    /** 承認時に保存した PDF を添付して送る。送信は後台任务（失敗は再試行、結果は送付記録に表示） */
    @Transactional
    public JobResponse sendMail(UUID id, InvoiceMailRequest request) {
        var r = request.normalized();
        deliverable(id);
        var pdf = purchases.storedPdf(id);
        var job =
                mail.send(new MailRequest(r.to(), r.cc(), r.subject(), r.text()).attach(pdf.fileId(), pdf.filename()));
        repository.saveAndFlush(PurchaseDelivery.mail(id, today(), r.to(), r.cc(), r.subject(), job.id()));
        return job;
    }

    /** 郵送・手渡しの記録（送付日は今日以前） */
    @Transactional
    public InvoiceDeliveryResponse record(UUID id, DeliveryRecordRequest r) {
        deliverable(id);
        if (r.method() == DeliveryMethod.MAIL)
            throw ApiException.badRequest("error.deliveryMethodMail").withField("method");
        if (r.deliveredOn().isAfter(today()))
            throw ApiException.badRequest("error.deliveredOnFuture").withField("deliveredOn");
        var note = r.note() == null || r.note().isBlank() ? null : r.note().strip();
        var saved = repository.saveAndFlush(PurchaseDelivery.manual(id, r.method(), r.deliveredOn(), note));
        return responses(List.of(saved)).getFirst();
    }

    /** 送付記録（新しい順） */
    public List<InvoiceDeliveryResponse> list(UUID id) {
        purchases.get(id); // 存在しなければ 404
        return responses(repository.findByPurchaseOrderIdOrderByDeliveredOnDescCreatedAtDesc(id));
    }

    private List<InvoiceDeliveryResponse> responses(List<PurchaseDelivery> deliveries) {
        var jobMap = jobs
                .findAllById(deliveries.stream()
                        .map(PurchaseDelivery::getJobId)
                        .filter(Objects::nonNull)
                        .toList())
                .stream()
                .collect(Collectors.toMap(Job::getId, Function.identity()));
        var names = userNames.of(deliveries);
        return deliveries.stream()
                .map(d -> {
                    var job = d.getJobId() == null ? null : jobMap.get(d.getJobId());
                    return new InvoiceDeliveryResponse(
                            d.getId(),
                            d.getMethod(),
                            d.getDeliveredOn(),
                            d.getTo(),
                            d.getCc(),
                            d.getSubject(),
                            d.getNote(),
                            job == null ? null : job.getStatus(),
                            job == null ? null : job.getErrorMessage(),
                            d.getCreatedAt(),
                            names.name(d.getCreatedBy()));
                })
                .toList();
    }

    /** 送付できるのは承認済み（発注済み・完了）の発注のみ */
    private PurchaseResponse deliverable(UUID id) {
        var order = purchases.get(id);
        if (order.status() != PurchaseStatus.ORDERED && order.status() != PurchaseStatus.COMPLETED)
            throw ApiException.conflict("error.purchaseNotDeliverable");
        return order;
    }

    /** テンプレートの差し込み項目 */
    static Map<String, String> placeholders(PurchaseResponse p, String contact, String companyName) {
        var money = PdfTable.moneyFormat(p.currency());
        var values = new LinkedHashMap<String, String>();
        values.put("発注先", p.partner() == null ? "" : p.partner().name());
        values.put("担当者", contact != null ? contact : "ご担当者");
        values.put("発注番号", p.number());
        values.put("件名", p.title());
        values.put("発注金額", money.format(p.amount()));
        values.put("期間", PdfTable.DATE.format(p.startDate()) + "〜" + PdfTable.DATE.format(p.endDate()));
        values.put("自社名", companyName);
        return values;
    }

    static String fill(String template, Map<String, String> values) {
        return MailTemplates.fill(template, values);
    }

    private LocalDate today() {
        return LocalDate.now(clock.withZone(system.zone()));
    }

    private Optional<String> currentUserEmail() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) return Optional.empty();
        try {
            return users.findById(UUID.fromString(auth.getName()))
                    .map(SysUser::getEmail)
                    .filter(e -> !e.isBlank());
        } catch (IllegalArgumentException e) {
            return Optional.empty();
        }
    }
}
