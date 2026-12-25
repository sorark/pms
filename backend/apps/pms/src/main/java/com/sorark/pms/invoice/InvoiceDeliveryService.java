package com.sorark.pms.invoice;

import com.sorark.pms.company.CompanyService;
import com.sorark.pms.company.MailTemplates;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.DeliveryRecordRequest;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.InvoiceDeliveryResponse;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.InvoiceMailRequest;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.MailDraft;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceResponse;
import com.sorark.pms.partner.PartnerContact;
import com.sorark.pms.partner.PartnerContactRepository;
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
 * 請求書の送付：確定した請求書を PDF 添付のメールで送る（後台任务）、郵送・手渡しを記録する。
 * 送付記録は請求書一覧の「送付状況」になる。
 */
@Service
@Transactional(readOnly = true)
public class InvoiceDeliveryService {

    /** 自社情報にテンプレートがないときの件名・本文 */
    static final String DEFAULT_SUBJECT = "【請求書送付】{件名}（{請求番号}）";

    static final String DEFAULT_BODY = """
            {取引先}
            {担当者} 様

            いつもお世話になっております。{自社名}でございます。

            {件名}の請求書を添付にてお送りいたします。
            ご確認のほど、よろしくお願いいたします。

            請求番号：{請求番号}
            ご請求金額：{請求金額}（税込）
            お支払期限：{支払期限}

            ──────────────────────
            {自社名}
            {送信者部署}　{送信者}
            〒{郵便番号}　{住所}
            TEL：{送信者電話}
            Mail：{送信者メール}
            {ホームページ}
            ──────────────────────""";

    private final InvoiceService invoices;
    private final InvoiceDeliveryRepository repository;
    private final PartnerContactRepository contacts;
    private final CompanyService company;
    private final MailTemplates templates;
    private final SysUserRepository users;
    private final MailService mail;
    private final JobRepository jobs;
    private final UserNames userNames;
    private final RakuSystemProperties system;
    private final Clock clock;

    public InvoiceDeliveryService(
            InvoiceService invoices,
            InvoiceDeliveryRepository repository,
            PartnerContactRepository contacts,
            CompanyService company,
            MailTemplates templates,
            SysUserRepository users,
            MailService mail,
            JobRepository jobs,
            UserNames userNames,
            RakuSystemProperties system,
            Clock clock) {
        this.invoices = invoices;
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

    /** メール送信画面の初期値 */
    @Transactional
    public MailDraft mailDraft(UUID id) {
        var invoice = issued(id);
        var c = company.get();
        var contact = Optional.ofNullable(invoice.contactId()).flatMap(contacts::findById);
        var values = placeholders(invoice, c.name());
        values.putAll(templates.signature(c));
        var subject = fill(c.mailSubject() != null ? c.mailSubject() : DEFAULT_SUBJECT, values);
        return new MailDraft(
                contact.map(PartnerContact::getEmail).filter(Objects::nonNull).stream()
                        .toList(),
                currentUserEmail().stream().toList(),
                subject.length() > 200 ? subject.substring(0, 200) : subject,
                fill(c.mailBody() != null ? c.mailBody() : DEFAULT_BODY, values),
                invoices.storedPdf(id).filename());
    }

    /** 確定時に保存した PDF を添付して送る。送信は後台任务（失敗は再試行、結果は送付記録に表示） */
    @Transactional
    public JobResponse sendMail(UUID id, InvoiceMailRequest request) {
        var r = request.normalized();
        issued(id);
        var pdf = invoices.storedPdf(id);
        var job =
                mail.send(new MailRequest(r.to(), r.cc(), r.subject(), r.text()).attach(pdf.fileId(), pdf.filename()));
        repository.saveAndFlush(InvoiceDelivery.mail(id, today(), r.to(), r.cc(), r.subject(), job.id()));
        return job;
    }

    /** 郵送・手渡しの記録（送付日は今日以前） */
    @Transactional
    public InvoiceDeliveryResponse record(UUID id, DeliveryRecordRequest r) {
        issued(id);
        if (r.method() == DeliveryMethod.MAIL)
            throw ApiException.badRequest("error.deliveryMethodMail").withField("method");
        if (r.deliveredOn().isAfter(today()))
            throw ApiException.badRequest("error.deliveredOnFuture").withField("deliveredOn");
        var note = r.note() == null || r.note().isBlank() ? null : r.note().strip();
        var saved = repository.saveAndFlush(InvoiceDelivery.manual(id, r.method(), r.deliveredOn(), note));
        return responses(List.of(saved)).getFirst();
    }

    /** 送付記録（新しい順） */
    public List<InvoiceDeliveryResponse> list(UUID id) {
        invoices.get(id); // 存在しなければ 404
        return responses(repository.findByInvoiceIdOrderByDeliveredOnDescCreatedAtDesc(id));
    }

    private List<InvoiceDeliveryResponse> responses(List<InvoiceDelivery> deliveries) {
        var jobMap = jobs
                .findAllById(deliveries.stream()
                        .map(InvoiceDelivery::getJobId)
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

    /** 送付できるのは確定した請求書のみ（下書き・取消は不可） */
    private InvoiceResponse issued(UUID id) {
        var invoice = invoices.get(id);
        if (invoice.status() != InvoiceStatus.ISSUED) throw ApiException.conflict("error.invoiceNotDeliverable");
        return invoice;
    }

    /** テンプレートの差し込み項目 */
    static Map<String, String> placeholders(InvoiceResponse i, String companyName) {
        var money = InvoicePdfRenderer.moneyFormat(i.currency());
        var values = new LinkedHashMap<String, String>();
        values.put("取引先", i.billTo().name());
        values.put("担当者", i.billTo().contact() != null ? i.billTo().contact() : "ご担当者");
        values.put("請求番号", i.number());
        values.put("件名", i.title());
        values.put("請求金額", money.format(i.total()));
        values.put("支払期限", InvoicePdfRenderer.DATE.format(i.dueDate()));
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
