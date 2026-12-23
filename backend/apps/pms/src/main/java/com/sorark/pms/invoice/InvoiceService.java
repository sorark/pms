package com.sorark.pms.invoice;

import com.sorark.pms.ai.AiConditionFilter;
import com.sorark.pms.company.CompanyService;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.invoice.InvoiceDtos.BillTo;
import com.sorark.pms.invoice.InvoiceDtos.CandidateResponse;
import com.sorark.pms.invoice.InvoiceDtos.GenerateRequest;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceCancelRequest;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceLineRequest;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceLineResponse;
import com.sorark.pms.invoice.InvoiceDtos.InvoicePaymentResponse;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceQuery;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceRequest;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceResponse;
import com.sorark.pms.invoice.InvoiceDtos.IssueApproval;
import com.sorark.pms.invoice.InvoiceDtos.IssuePayload;
import com.sorark.pms.invoice.InvoiceDtos.IssueRequest;
import com.sorark.pms.invoice.InvoiceDtos.OrderBillingResponse;
import com.sorark.pms.invoice.InvoiceDtos.OrderRef;
import com.sorark.pms.invoice.InvoiceDtos.TaxSummary;
import com.sorark.pms.order.OrderDtos.CodeName;
import com.sorark.pms.order.OrderStatus;
import com.sorark.pms.order.OrderUnit;
import com.sorark.pms.order.SalesOrder;
import com.sorark.pms.order.SalesOrderLine;
import com.sorark.pms.order.SalesOrderRepository;
import com.sorark.pms.order.Settlement;
import com.sorark.pms.partner.Partner;
import com.sorark.pms.partner.PartnerContact;
import com.sorark.pms.partner.PartnerContactRepository;
import com.sorark.pms.partner.PartnerRepository;
import com.sorark.pms.worktime.WorkActuals;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
import com.sorark.raku.system.approval.ApprovalService;
import com.sorark.raku.system.approval.ApprovalStatus;
import com.sorark.raku.system.file.FileService;
import com.sorark.raku.system.notification.Notification;
import com.sorark.raku.system.notification.NotificationService;
import com.sorark.raku.system.user.UserNames;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Currency;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 請求書（第 1 阶段：下書き → 確定（発行）→ 取消。承認・入金管理なし）。
 *
 * <p>業務規則：
 *
 * <ul>
 *   <li>明細金額 = 単価 × 数量、精算額 =（稼働時間 − 上限）× 超過単価 または −（下限 − 稼働時間）× 控除単価。いずれも通貨の小数位で切り捨て
 *   <li>消費税は税区分ごとに税抜額を合計してから一回だけ計算し、切り捨て（インボイス制度の端数処理）
 *   <li>同じ受注明細は同じ対象月に一度だけ請求できる（取消した請求書は除く）
 *   <li>番号（S2026-0001）は確定時に確定日の年ごとの連番で採番する（欠番が出ない）
 * </ul>
 */
@Service
@Transactional(readOnly = true)
public class InvoiceService {

    private static final Set<String> SORTABLE =
            Set.of("number", "billingMonth", "invoiceDate", "dueDate", "total", "paidAmount", "createdAt", "updatedAt");

    /** 請求書を作れる受注の状態 */
    private static final Set<OrderStatus> BILLABLE = Set.of(OrderStatus.ORDERED, OrderStatus.COMPLETED);

    /** 通知：確定した請求書の取消 */
    static final String CANCELLED = "invoice.cancelled";

    /** 自動で請求する明細の単位（式は手動で追加する） */

    /** 金額・精算額・消費税の端数処理（業務規則：切り捨て） */
    private static final RoundingMode ROUNDING = RoundingMode.DOWN;

    /** numeric(15,2) の上限 */
    private static final BigDecimal MAX_AMOUNT = new BigDecimal("10000000000000");

    private final InvoiceRepository repository;
    private final PartnerRepository partners;
    private final PartnerContactRepository contacts;
    private final SalesOrderRepository orders;
    private final EmployeeRepository employees;
    private final Currencies currencies;
    private final UserNames userNames;
    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final Clock clock;
    private final ApprovalService approvals;
    private final NotificationService notifications;
    private final CompanyService company;
    private final InvoicePdfRenderer pdfRenderer;
    private final FileService files;

    /** ApprovalService は確定申請の handler（→ InvoiceService）を持つので、循環しないよう遅延取得する */
    private final AiConditionFilter aiConditions;

    private final WorkActuals workActuals;

    public InvoiceService(
            InvoiceRepository repository,
            PartnerRepository partners,
            PartnerContactRepository contacts,
            SalesOrderRepository orders,
            EmployeeRepository employees,
            Currencies currencies,
            UserNames userNames,
            JdbcClient jdbc,
            RakuSystemProperties system,
            Clock clock,
            @Lazy ApprovalService approvals,
            NotificationService notifications,
            CompanyService company,
            InvoicePdfRenderer pdfRenderer,
            FileService files,
            AiConditionFilter aiConditions,
            WorkActuals workActuals) {
        this.repository = repository;
        this.partners = partners;
        this.contacts = contacts;
        this.orders = orders;
        this.employees = employees;
        this.currencies = currencies;
        this.userNames = userNames;
        this.jdbc = jdbc;
        this.system = system;
        this.clock = clock;
        this.approvals = approvals;
        this.notifications = notifications;
        this.company = company;
        this.pdfRenderer = pdfRenderer;
        this.files = files;
        this.aiConditions = aiConditions;
        this.workActuals = workActuals;
    }

    public PageResult<InvoiceResponse> list(InvoiceQuery q) {
        var sort = q.sort() == null || q.sort().isBlank() ? "billingMonth.desc" : q.sort();
        var page = repository.findAll(spec(q), Pageables.of(q.page(), q.pageSize(), sort, SORTABLE));
        var toResponse = responses(page.getContent());
        return PageResult.of(page, toResponse::apply);
    }

    public InvoiceResponse get(UUID id) {
        var invoice = find(id);
        return responses(List.of(invoice)).apply(invoice);
    }

    @Transactional
    public InvoiceResponse create(InvoiceRequest request) {
        var invoice = repository.save(build(request.normalized(), null));
        repository.flush();
        return responses(List.of(invoice)).apply(invoice);
    }

    @Transactional
    public InvoiceResponse update(UUID id, InvoiceRequest request) {
        var r = request.normalized();
        var invoice = find(id);
        OptimisticLock.check(r.version(), invoice.getVersion());
        requireDraft(invoice);
        // 承認中は変更できない（差し戻し後は修正して再申請する）
        var approval = activeApproval(id);
        if (approval != null && approval.status() == ApprovalStatus.PENDING)
            throw ApiException.conflict("error.invoiceInApproval");
        build(r, invoice);
        repository.flush();
        return responses(List.of(invoice)).apply(invoice);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var invoice = find(id);
        OptimisticLock.check(version, invoice.getVersion());
        requireDraft(invoice);
        // 進行中の確定申請があれば、取下げてから削除する
        if (activeApproval(id) != null) throw ApiException.conflict("error.invoiceInApproval");
        repository.delete(invoice);
    }

    // ---------------------------------------------------------------- 確定申請・確定・取消

    /** 確定申請（請求書の確定は経理担当の承認で行う） */
    @Transactional
    public ApprovalResponse submitIssue(IssueRequest request) {
        return approvals.submit(InvoiceIssueApproval.TYPE, new IssuePayload(request.invoiceId(), request.version()));
    }

    /** 差し戻し後の再申請：修正後の最新の請求書で申請し直す */
    @Transactional
    public ApprovalResponse resubmitIssue(UUID approvalId, long version) {
        var current = approvals.payload(approvalId, IssuePayload.class);
        var invoice = find(current.invoiceId());
        return approvals.resubmit(approvalId, version, new IssuePayload(invoice.getId(), invoice.getVersion()));
    }

    /** 確定申請の検査（申請・再申請時）：下書きで、数量・稼働時間が入っていること */
    void checkIssuable(IssuePayload p) {
        var invoice = find(p.invoiceId());
        OptimisticLock.check(p.invoiceVersion(), invoice.getVersion());
        requireDraft(invoice);
        checkLines(invoice);
    }

    /** 申請一覧の概要：対象月 取引先 件名 */
    String issueSummary(IssuePayload p) {
        var invoice = find(p.invoiceId());
        var partner =
                partners.findById(invoice.getPartnerId()).map(Partner::getName).orElse("");
        return YearMonth.from(invoice.getBillingMonth()) + " " + partner + " " + invoice.getTitle();
    }

    /** 承認されたとき：申請後に請求書が変更・削除されていたら確定しない */
    void issueApproved(IssuePayload p) {
        var invoice = repository
                .findById(p.invoiceId())
                .orElseThrow(() -> ApiException.conflict("error.approvalTargetChanged"));
        if (invoice.getVersion() != p.invoiceVersion() || invoice.getStatus() != InvoiceStatus.DRAFT)
            throw ApiException.conflict("error.approvalTargetChanged");
        issue(invoice);
    }

    /** 確定（発行）：数量・稼働時間の入力を確認し、番号を採番して宛名を写す。通常は承認時（演示数据は直接） */
    @Transactional
    public InvoiceResponse issue(UUID id, long version) {
        var invoice = find(id);
        OptimisticLock.check(version, invoice.getVersion());
        requireDraft(invoice);
        issue(invoice);
        return responses(List.of(invoice)).apply(invoice);
    }

    private void checkLines(Invoice invoice) {
        var lines = invoice.getLines();
        for (int i = 0; i < lines.size(); i++) {
            var line = lines.get(i);
            if (line.quantity().signum() == 0)
                throw new ApiException(HttpStatus.BAD_REQUEST, "error.invoiceQuantityZero", i + 1);
            if (line.hasSettlement() && line.workHours() == null)
                throw new ApiException(HttpStatus.BAD_REQUEST, "error.invoiceHoursRequired", i + 1);
        }
        checkInvoiced(lines, invoice.getBillingMonth(), invoice.getId());
    }

    private void issue(Invoice invoice) {
        checkLines(invoice);
        var partner = partners.findById(invoice.getPartnerId()).orElse(null);
        var contact = invoice.getContactId() == null
                ? null
                : contacts.findById(invoice.getContactId()).orElse(null);
        var billTo = billTo(partner, contact);
        invoice.issue(
                nextNumber(invoice.getInvoiceDate().getYear()),
                new Invoice.BillTo(billTo.name(), billTo.postalCode(), billTo.address(), billTo.contact()),
                clock.instant(),
                currentUserId());
        repository.flush();
        storePdf(invoice);
    }

    // ---------------------------------------------------------------- PDF

    /** PDF（ファイル名と内容）。確定・取消した請求書は確定時に保存した原本、下書きはその場で作るプレビュー（透かし入り） */
    public record Pdf(String filename, byte[] content) {}

    @Transactional
    public Pdf pdf(UUID id) {
        var invoice = find(id);
        if (invoice.getStatus() == InvoiceStatus.DRAFT) {
            var response = responses(List.of(invoice)).apply(invoice);
            return new Pdf(InvoicePdfRenderer.filename(response), pdfRenderer.render(response, company.get(), true));
        }
        var stored = storedPdf(invoice);
        var file = files.findAll(List.of(stored.fileId())).stream()
                .findFirst()
                .orElseThrow(() -> ApiException.notFound("error.fileNotFound"));
        try (var in = files.openContent(file)) {
            return new Pdf(stored.filename(), in.readAllBytes());
        } catch (java.io.IOException e) {
            throw ApiException.notFound("error.fileNotFound");
        }
    }

    /** 保存した PDF の文件 ID と（メール添付用の）ファイル名 */
    record StoredPdf(UUID fileId, String filename) {}

    /** 確定・取消した請求書の PDF（この機能より前に確定した請求書は、最初に使うときに作って保存する） */
    @Transactional
    StoredPdf storedPdf(UUID id) {
        return storedPdf(find(id));
    }

    private StoredPdf storedPdf(Invoice invoice) {
        if (invoice.getStatus() == InvoiceStatus.DRAFT) throw new IllegalStateException("draft has no stored pdf");
        if (invoice.getPdfFileId() == null) storePdf(invoice);
        var response = responses(List.of(invoice)).apply(invoice);
        return new StoredPdf(invoice.getPdfFileId(), InvoicePdfRenderer.filename(response));
    }

    /** 確定した内容（宛名・自社情報はこの時点のもの）で PDF を作り、文件模块に保存して請求書に記録する */
    private void storePdf(Invoice invoice) {
        var response = responses(List.of(invoice)).apply(invoice);
        var bytes = pdfRenderer.render(response, company.get(), false);
        var saved = files.store(
                InvoicePdfRenderer.filename(response),
                new java.io.ByteArrayInputStream(bytes),
                bytes.length,
                invoice.getIssuedBy());
        invoice.attachPdf(saved.id());
        repository.flush();
    }

    /** 取消：確定した請求書のみ（下書きは削除する）。理由を残し、営業担当に通知する */
    @Transactional
    public InvoiceResponse cancel(UUID id, InvoiceCancelRequest request) {
        var invoice = find(id);
        OptimisticLock.check(request.version(), invoice.getVersion());
        if (invoice.getStatus() != InvoiceStatus.ISSUED) throw ApiException.conflict("error.invoiceNotIssued");
        // 入金を消込済みの請求書は、入金の消込を外してから取消す
        if (invoice.getPaidAmount().signum() != 0) throw ApiException.conflict("error.invoiceHasPayments");
        var actor = currentUserId();
        invoice.cancel(request.reason().trim(), clock.instant(), actor);
        repository.flush();
        notifyCancelled(invoice, actor);
        return responses(List.of(invoice)).apply(invoice);
    }

    /** 営業担当（受注の担当者、受注がなければ取引先の自社担当）の社員のアカウントへ。操作した本人には送らない */
    private void notifyCancelled(Invoice invoice, UUID actor) {
        var userId = salesUserId(invoice);
        if (userId == null || userId.equals(actor)) return;
        notifications.notify(
                List.of(userId),
                Notification.of(CANCELLED, invoice.getNumber(), invoice.getTitle(), invoice.getCancelReason())
                        .link("/invoices/" + invoice.getId()));
    }

    /** 営業担当のアカウント：受注の担当者、受注がなければ取引先の自社担当（アカウントがなければ null） */
    UUID salesUserId(Invoice invoice) {
        var order = invoice.getOrderId() == null
                ? null
                : orders.findById(invoice.getOrderId()).orElse(null);
        var ownerId = order != null && order.getOwnerId() != null
                ? order.getOwnerId()
                : partners.findById(invoice.getPartnerId())
                        .map(Partner::getOwnerId)
                        .orElse(null);
        return ownerId == null
                ? null
                : employees.findById(ownerId).map(Employee::getUserId).orElse(null);
    }

    private IssueApproval activeApproval(UUID invoiceId) {
        var key = InvoiceIssueApproval.subjectKey(invoiceId);
        var ref = approvals.active(InvoiceIssueApproval.TYPE, List.of(key)).get(key);
        return ref == null ? null : new IssueApproval(ref.id(), ref.status());
    }

    // ---------------------------------------------------------------- 受注から一括作成

    /** 対象月に受注期間が重なる「受注」状態の受注のうち、自動で請求できる明細があるもの（番号順） */
    public List<CandidateResponse> candidates(String month) {
        var ym = month(month);
        var start = ym.atDay(1);
        var end = ym.atEndOfMonth();
        Specification<SalesOrder> spec = (root, query, cb) -> cb.and(
                cb.equal(root.get("status"), OrderStatus.ORDERED),
                cb.lessThanOrEqualTo(root.get("startDate"), end),
                cb.greaterThanOrEqualTo(root.get("endDate"), start));
        var list = orders.findAll(spec, Sort.by("number"));
        var billable = new LinkedHashMap<SalesOrder, List<SalesOrderLine>>();
        for (var order : list) {
            var lines = billableLines(order, ym);
            if (!lines.isEmpty()) billable.put(order, lines);
        }
        var invoiced =
                invoicedLineIds(billable.values().stream().flatMap(List::stream).toList(), start);
        var partnerMap = codeNames(
                partners.findAllById(
                        billable.keySet().stream().map(SalesOrder::getPartnerId).collect(Collectors.toSet())),
                Partner::getId,
                p -> new CodeName(p.getCode(), p.getName()));
        var ownerMap = codeNames(
                employees.findAllById(
                        billable.keySet().stream().map(SalesOrder::getOwnerId).collect(Collectors.toSet())),
                e -> e.getId(),
                e -> new CodeName(e.getCode(), e.getName()));
        return billable.entrySet().stream()
                .map(e -> {
                    var o = e.getKey();
                    var done = (int) e.getValue().stream()
                            .filter(l -> invoiced.contains(l.lineId()))
                            .count();
                    return new CandidateResponse(
                            o.getId(),
                            o.getNumber(),
                            o.getTitle(),
                            o.getPartnerId(),
                            partnerMap.get(o.getPartnerId()),
                            o.getCustomerOrderNo(),
                            ownerMap.get(o.getOwnerId()),
                            e.getValue().size(),
                            done);
                })
                .toList();
    }

    /**
     * 受注ごとに対象月の請求書（下書き）を作る。明細はまだ請求していない明細（人月は数量 1、時間は承認済みの作業時間か 0、一式は期間の終わりの月に受注の数量）、
     * 請求日は対象月の末日、支払期限は取引先の支払条件から計算、担当者は取引先の主担当。請求する明細がない受注は作らない。
     */
    @Transactional
    public List<InvoiceResponse> generate(GenerateRequest request) {
        var ym = month(request.month());
        var created = new ArrayList<Invoice>();
        for (var orderId : request.orderIds().stream().distinct().toList()) {
            var order = orders.findById(orderId)
                    .orElseThrow(
                            () -> ApiException.badRequest("error.orderNotFound").withField("orderIds"));
            if (order.getStatus() != OrderStatus.ORDERED)
                throw ApiException.badRequest("error.invoiceOrderStatus").withField("orderIds");
            var lines = billableLines(order, ym);
            var invoiced = invoicedLineIds(lines, ym.atDay(1));
            lines = lines.stream().filter(l -> !invoiced.contains(l.lineId())).toList();
            if (lines.isEmpty()) continue;

            var employeeNames = employees
                    .findAllById(lines.stream()
                            .map(SalesOrderLine::employeeId)
                            .filter(Objects::nonNull)
                            .collect(Collectors.toSet()))
                    .stream()
                    .collect(Collectors.toMap(e -> e.getId(), e -> e.getName()));
            // 承認済みの作業時間があれば、時間の明細の数量と上下割の稼働時間に入れる（後から変更できる）
            var approved = workActuals.approved(
                    List.of(ym.atDay(1)),
                    lines.stream().map(SalesOrderLine::lineId).toList());
            var requestLines = lines.stream()
                    .map(l -> {
                        var hours = WorkActuals.hours(approved, ym, l.lineId(), null);
                        return new InvoiceLineRequest(
                                null,
                                l.lineId(),
                                l.item(),
                                l.unit(),
                                l.unitPrice(),
                                switch (l.unit()) {
                                    case MONTH -> BigDecimal.ONE;
                                    case HOUR -> hours == null ? BigDecimal.ZERO : hours;
                                    case LOT -> l.quantity();
                                },
                                TaxCategory.STANDARD,
                                l.settlement() == Settlement.RANGE ? hours : null,
                                l.employeeId() == null ? null : employeeNames.get(l.employeeId()));
                    })
                    .toList();
            var contact = contacts.findAllByPartnerId(order.getPartnerId()).stream()
                    .filter(PartnerContact::isPrimary)
                    .findFirst()
                    .map(PartnerContact::getId)
                    .orElse(null);
            var r = new InvoiceRequest(
                    order.getPartnerId(),
                    contact,
                    order.getId(),
                    order.getTitle(),
                    ym.toString(),
                    ym.atEndOfMonth(),
                    null,
                    order.getCurrency(),
                    requestLines,
                    null,
                    null);
            created.add(repository.save(build(r, null)));
        }
        repository.flush();
        var toResponse = responses(created);
        return created.stream().map(toResponse).toList();
    }

    /** 受注の請求状況（確定・下書きの小計の合計と残額） */
    public OrderBillingResponse orderBilling(UUID orderId) {
        var order = orders.findById(orderId).orElseThrow(() -> ApiException.notFound("error.orderNotFound"));
        var sums = new EnumMap<InvoiceStatus, BigDecimal>(InvoiceStatus.class);
        jdbc.sql("""
                        select status, sum(subtotal) as amount from invoice
                        where order_id = :orderId and deleted_at is null and status in ('ISSUED', 'DRAFT')
                        group by status""")
                .param("orderId", orderId)
                .query((rs, n) -> Map.entry(InvoiceStatus.valueOf(rs.getString("status")), rs.getBigDecimal("amount")))
                .list()
                .forEach(e -> sums.put(e.getKey(), e.getValue()));
        var currency = order.getCurrency();
        var issued = sums.getOrDefault(InvoiceStatus.ISSUED, BigDecimal.ZERO);
        var remaining = order.getAmount().subtract(issued);
        var paid =
                jdbc.sql("""
                        select coalesce(sum(paid_amount), 0) from invoice
                        where order_id = :orderId and deleted_at is null and status = 'ISSUED'""").param("orderId", orderId).query(BigDecimal.class).single();
        return new OrderBillingResponse(
                currency,
                Money.scaled(order.getAmount(), currency),
                Money.scaled(issued, currency),
                Money.scaled(sums.getOrDefault(InvoiceStatus.DRAFT, BigDecimal.ZERO), currency),
                Money.scaled(remaining, currency),
                remaining.signum() < 0,
                Money.scaled(paid, currency));
    }

    // ---------------------------------------------------------------- 検査・計算

    /** 请求を検査して請求書を作る（current が null）または下書きを更新する */
    private Invoice build(InvoiceRequest r, Invoice current) {
        var currency = currencies.resolve(r.currency());
        var month = month(r.billingMonth()).atDay(1);

        // 顧客・担当者は新しく指定した値だけ検査する
        var partnerChanged = current == null || !r.partnerId().equals(current.getPartnerId());
        var partner = partners.findById(r.partnerId()).orElse(null);
        if (partnerChanged) {
            if (partner == null)
                throw ApiException.badRequest("error.partnerNotFound").withField("partnerId");
            if (!partner.isCustomer())
                throw ApiException.badRequest("error.partnerNotCustomer").withField("partnerId");
        }
        if (r.contactId() != null
                && (partnerChanged || !r.contactId().equals(current.getContactId()))
                && contacts.findByIdAndPartnerId(r.contactId(), r.partnerId()).isEmpty())
            throw ApiException.badRequest("error.contactNotFound").withField("contactId");

        SalesOrder order = null;
        if (r.orderId() != null) {
            var orderChanged = current == null || !r.orderId().equals(current.getOrderId());
            order = orders.findById(r.orderId()).orElse(null);
            if (order == null)
                throw ApiException.badRequest("error.orderNotFound").withField("orderId");
            if (!order.getPartnerId().equals(r.partnerId()))
                throw ApiException.badRequest("error.invoiceOrderPartner").withField("orderId");
            if (orderChanged && !BILLABLE.contains(order.getStatus()))
                throw ApiException.badRequest("error.invoiceOrderStatus").withField("orderId");
            if (!order.getCurrency().equals(currency))
                throw ApiException.badRequest("error.invoiceCurrency").withField("currency");
        }

        var dueDate = r.dueDate() != null ? r.dueDate() : dueDate(partner, YearMonth.from(month));
        if (dueDate.isBefore(r.invoiceDate()))
            throw ApiException.badRequest("error.invoiceDueBeforeDate").withField("dueDate");

        var lines = lines(r, currency, order, current == null ? List.of() : current.getLines());
        checkInvoiced(lines, month, current == null ? null : current.getId());

        var taxes = taxes(lines, currency);
        var subtotal = taxes.stream().map(TaxSummary::base).reduce(BigDecimal.ZERO, BigDecimal::add);
        var tax = taxes.stream().map(TaxSummary::tax).reduce(BigDecimal.ZERO, BigDecimal::add);
        var total = subtotal.add(tax);
        if (total.abs().compareTo(MAX_AMOUNT) >= 0)
            throw ApiException.badRequest("error.invoiceAmountTooLarge").withField("lines");
        var header = new Invoice.Header(
                r.partnerId(),
                r.contactId(),
                r.orderId(),
                r.title(),
                month,
                r.invoiceDate(),
                dueDate,
                currency,
                subtotal,
                tax,
                total,
                r.note());
        if (current == null) return new Invoice(header, lines);
        current.update(header, lines);
        return current;
    }

    /** 明細：受注明細の検査、金額・精算額の計算、既存の明細 ID の引き継ぎ */
    private List<InvoiceLine> lines(InvoiceRequest r, Currency currency, SalesOrder order, List<InvoiceLine> current) {
        var orderLines = order == null
                ? Map.<UUID, SalesOrderLine>of()
                : order.getLines().stream().collect(Collectors.toMap(SalesOrderLine::lineId, l -> l));
        var ids = current.stream().map(InvoiceLine::lineId).collect(Collectors.toSet());
        var used = new HashSet<UUID>();
        var linked = new HashSet<UUID>();
        var result = new ArrayList<InvoiceLine>();
        for (int i = 0; i < r.lines().size(); i++) {
            var l = r.lines().get(i);
            SalesOrderLine source = null;
            if (l.orderLineId() != null) {
                source = orderLines.get(l.orderLineId());
                if (source == null)
                    throw ApiException.badRequest("error.invoiceOrderLineNotFound")
                            .withField(field(i, "orderLineId"));
                if (!linked.add(l.orderLineId()))
                    throw ApiException.badRequest("error.invoiceLineDuplicated").withField(field(i, "orderLineId"));
            }
            requireScale(l.unitPrice(), currency, field(i, "unitPrice"));
            var amount = Money.round(l.unitPrice().multiply(l.quantity()), currency, ROUNDING);
            if (amount.compareTo(MAX_AMOUNT) >= 0)
                throw ApiException.badRequest("validation.amount").withField(field(i, "quantity"));

            // 精算条件は受注明細から写す（上下割のときだけ稼働時間を使う）
            var range = source != null && source.settlement() == Settlement.RANGE;
            var hours = range ? l.workHours() : null;
            var id = l.id() != null && ids.contains(l.id()) && used.add(l.id()) ? l.id() : UUID.randomUUID();
            result.add(new InvoiceLine(
                    id,
                    l.orderLineId(),
                    l.item(),
                    l.unit(),
                    l.unitPrice(),
                    l.quantity(),
                    amount,
                    l.taxCategory(),
                    hours,
                    range ? source.lowerHours() : null,
                    range ? source.upperHours() : null,
                    range ? source.excessRate() : null,
                    range ? source.deductionRate() : null,
                    range ? settlement(hours, source, currency) : null,
                    l.note()));
        }
        return result;
    }

    /** 精算額：上限超過は（稼働 − 上限）× 超過単価、下限未満は −（下限 − 稼働）× 控除単価。稼働時間未入力は null */
    static BigDecimal settlement(BigDecimal hours, SalesOrderLine terms, Currency currency) {
        if (hours == null) return null;
        if (hours.compareTo(terms.upperHours()) > 0)
            return Money.round(hours.subtract(terms.upperHours()).multiply(terms.excessRate()), currency, ROUNDING);
        if (hours.compareTo(terms.lowerHours()) < 0)
            return Money.round(terms.lowerHours().subtract(hours).multiply(terms.deductionRate()), currency, ROUNDING)
                    .negate();
        return BigDecimal.ZERO;
    }

    /** 税区分ごとの税抜額と消費税（合計してから一回だけ切り捨て）。明細にある税区分のみ、標準・軽減・対象外の順 */
    private static List<TaxSummary> taxes(List<InvoiceLine> lines, Currency currency) {
        var bases = new EnumMap<TaxCategory, BigDecimal>(TaxCategory.class);
        for (var l : lines) bases.merge(l.taxCategory(), l.netAmount(), BigDecimal::add);
        return bases.entrySet().stream()
                .map(e -> new TaxSummary(
                        e.getKey(),
                        e.getKey().rate(),
                        Money.scaled(e.getValue(), currency),
                        Money.scaled(
                                Money.round(e.getValue().multiply(e.getKey().ratio()), currency, ROUNDING), currency)))
                .toList();
    }

    /** 同じ受注明細を同じ対象月に請求済みなら、その明細のエラー */
    private void checkInvoiced(List<InvoiceLine> lines, LocalDate month, UUID self) {
        var ids = lines.stream()
                .map(InvoiceLine::orderLineId)
                .filter(Objects::nonNull)
                .toList();
        var taken = invoicedLineIds(ids, month, self);
        for (int i = 0; i < lines.size(); i++)
            if (lines.get(i).orderLineId() != null
                    && taken.contains(lines.get(i).orderLineId()))
                throw new ApiException(
                                HttpStatus.CONFLICT,
                                "error.invoiceLineInvoiced",
                                YearMonth.from(month).toString())
                        .withField(field(i, "orderLineId"));
    }

    /** 対象月の請求書（取消・自分自身を除く）で請求済みの受注明細 */
    private Set<UUID> invoicedLineIds(Collection<UUID> orderLineIds, LocalDate month, UUID self) {
        if (orderLineIds.isEmpty()) return Set.of();
        var sql = """
                select distinct l.order_line_id from invoice_line l join invoice i on i.id = l.invoice_id
                where l.order_line_id in (:ids) and i.billing_month = :month and i.status <> 'CANCELLED'
                  and i.deleted_at is null and l.deleted_at is null""";
        var spec = jdbc.sql(self == null ? sql : sql + " and i.id <> :self")
                .param("ids", orderLineIds)
                .param("month", month);
        if (self != null) spec = spec.param("self", self);
        return new HashSet<>(spec.query(UUID.class).list());
    }

    /**
     * 自動で請求する明細：人月・時間は明細期間（空は受注期間）が対象月に重なるもの、一式は期間の終わり（納品）が対象月のもの（仕入と同じ）
     */
    private static List<SalesOrderLine> billableLines(SalesOrder order, YearMonth month) {
        return order.getLines().stream()
                .filter(l -> {
                    var start = l.startDate() != null ? l.startDate() : order.getStartDate();
                    var end = l.endDate() != null ? l.endDate() : order.getEndDate();
                    if (l.unit() == OrderUnit.LOT) return YearMonth.from(end).equals(month);
                    return !start.isAfter(month.atEndOfMonth()) && !end.isBefore(month.atDay(1));
                })
                .toList();
    }

    /** 自動請求の対象から外す明細：対象月に請求済みのもの、一式はどの月でも請求済みのもの（手動で先に請求した場合など） */
    private Set<UUID> invoicedLineIds(List<SalesOrderLine> lines, LocalDate month) {
        var result = invoicedLineIds(lines.stream().map(SalesOrderLine::lineId).toList(), month, null);
        var lots = lines.stream()
                .filter(l -> l.unit() == OrderUnit.LOT)
                .map(SalesOrderLine::lineId)
                .toList();
        if (!lots.isEmpty())
            result.addAll(jdbc.sql("""
                            select distinct l.order_line_id from invoice_line l join invoice i on i.id = l.invoice_id
                            where l.order_line_id in (:ids) and i.status <> 'CANCELLED'
                              and i.deleted_at is null and l.deleted_at is null""").param("ids", lots).query(UUID.class).list());
        return result;
    }

    /** 支払期限：対象月から支払月（既定 翌月）後の支払日（既定 末日、月の日数を超えると末日） */
    private static LocalDate dueDate(Partner partner, YearMonth month) {
        var months = partner != null && partner.getPaymentMonth() != null ? partner.getPaymentMonth() : 1;
        var day = partner != null && partner.getPaymentDay() != null ? partner.getPaymentDay() : 31;
        var due = month.plusMonths(months);
        return due.atDay(Math.min(day, due.lengthOfMonth()));
    }

    private static BillTo billTo(Partner partner, PartnerContact contact) {
        String contactName = null;
        if (contact != null)
            contactName = contact.getDepartment() == null
                    ? contact.getName()
                    : contact.getDepartment() + " " + contact.getName();
        return partner == null
                ? new BillTo("", null, null, contactName)
                : new BillTo(partner.getName(), partner.getPostalCode(), partner.getAddress(), contactName);
    }

    private static void requireDraft(Invoice invoice) {
        if (invoice.getStatus() != InvoiceStatus.DRAFT) throw ApiException.conflict("error.invoiceNotDraft");
    }

    /** 小数位が通貨の桁数を超えるとき、その項目のエラー */
    private static void requireScale(BigDecimal amount, Currency currency, String field) {
        if (amount != null && amount.stripTrailingZeros().scale() > Money.digits(currency))
            throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            Money.SCALE_ERROR,
                            currency.getCurrencyCode(),
                            Money.digits(currency))
                    .withField(field);
    }

    private static String field(int i, String name) {
        return "lines[" + i + "]." + name;
    }

    private static YearMonth month(String value) {
        try {
            return YearMonth.parse(value);
        } catch (DateTimeParseException | NullPointerException e) {
            throw ApiException.badRequest("error.badRequest");
        }
    }

    /** S2026-0001 形式：確定日（業務時区）の年ごとの連番 */
    /** 番号の年は業務日付（@param year）の年。登録した日の年ではない */
    private String nextNumber(int year) {
        var no = jdbc.sql("""
                        insert into invoice_number (year, last_no) values (:year, 1)
                        on conflict (year) do update set last_no = invoice_number.last_no + 1
                        returning last_no""").param("year", year).query(Integer.class).single();
        return "S%d-%04d".formatted(year, no);
    }

    private static UUID currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated()) return null;
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    // ---------------------------------------------------------------- 响应

    private Function<Invoice, InvoiceResponse> responses(Collection<Invoice> invoices) {
        var partnerList = partners.findAllById(
                invoices.stream().map(Invoice::getPartnerId).collect(Collectors.toSet()));
        var partnerMap = partnerList.stream().collect(Collectors.toMap(Partner::getId, p -> p));
        var contactMap = contacts
                .findAllById(invoices.stream()
                        .map(Invoice::getContactId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(PartnerContact::getId, c -> c));
        var orderMap = orders
                .findAllById(invoices.stream()
                        .map(Invoice::getOrderId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(SalesOrder::getId, o -> o));
        var userIds = new HashSet<UUID>();
        invoices.forEach(i -> {
            userIds.add(i.getCreatedBy());
            userIds.add(i.getUpdatedBy());
            userIds.add(i.getIssuedBy());
            userIds.add(i.getCancelledBy());
        });
        userIds.remove(null);
        var approvedHours = workActuals.approved(
                invoices.stream().map(Invoice::getBillingMonth).collect(Collectors.toSet()),
                invoices.stream()
                        .flatMap(i -> i.getLines().stream())
                        .map(InvoiceLine::orderLineId)
                        .toList());
        var names = userNames.ofIds(userIds);
        var paymentMap = payments(invoices.stream().map(Invoice::getId).toList());
        var deliveredMap = deliveredOn(invoices.stream()
                .filter(i -> i.getStatus() != InvoiceStatus.DRAFT)
                .map(Invoice::getId)
                .toList());
        var today = LocalDate.now(clock.withZone(system.zone()));
        var approvalMap = approvals.active(
                InvoiceIssueApproval.TYPE,
                invoices.stream()
                        .filter(i -> i.getStatus() == InvoiceStatus.DRAFT)
                        .map(i -> InvoiceIssueApproval.subjectKey(i.getId()))
                        .toList());
        return inv -> {
            var approval = approvalMap.get(InvoiceIssueApproval.subjectKey(inv.getId()));
            var currency = inv.getCurrency();
            var partner = partnerMap.get(inv.getPartnerId());
            var order = inv.getOrderId() == null ? null : orderMap.get(inv.getOrderId());
            var issued = inv.getBillTo();
            var billTo = issued != null
                    ? new BillTo(issued.name(), issued.postalCode(), issued.address(), issued.contact())
                    : billTo(partner, inv.getContactId() == null ? null : contactMap.get(inv.getContactId()));
            var lines = inv.getLines().stream()
                    .map(l -> new InvoiceLineResponse(
                            l.lineId(),
                            l.orderLineId(),
                            l.item(),
                            l.unit(),
                            Money.scaled(l.unitPrice(), currency),
                            plain(l.quantity()),
                            Money.scaled(l.amount(), currency),
                            l.taxCategory(),
                            plain(l.workHours()),
                            plain(l.lowerHours()),
                            plain(l.upperHours()),
                            Money.scaled(l.excessRate(), currency),
                            Money.scaled(l.deductionRate(), currency),
                            Money.scaled(l.settlementAmount(), currency),
                            l.note(),
                            plain(WorkActuals.hours(
                                    approvedHours, YearMonth.from(inv.getBillingMonth()), l.orderLineId(), null))))
                    .toList();
            return new InvoiceResponse(
                    inv.getId(),
                    inv.getNumber(),
                    inv.getPartnerId(),
                    partner == null ? null : new CodeName(partner.getCode(), partner.getName()),
                    inv.getContactId(),
                    inv.getOrderId(),
                    order == null ? null : new OrderRef(order.getNumber(), order.getTitle()),
                    order == null ? null : order.getCustomerOrderNo(),
                    inv.getTitle(),
                    YearMonth.from(inv.getBillingMonth()).toString(),
                    inv.getInvoiceDate(),
                    inv.getDueDate(),
                    inv.getStatus(),
                    currency,
                    Money.scaled(inv.getSubtotal(), currency),
                    Money.scaled(inv.getTax(), currency),
                    Money.scaled(inv.getTotal(), currency),
                    taxes(inv.getLines(), currency),
                    lines,
                    billTo,
                    inv.getNote(),
                    inv.getIssuedAt(),
                    names.name(inv.getIssuedBy()),
                    approval == null ? null : new IssueApproval(approval.id(), approval.status()),
                    inv.getCancelReason(),
                    inv.getCancelledAt(),
                    names.name(inv.getCancelledBy()),
                    Money.scaled(inv.getPaidAmount(), currency),
                    Money.scaled(inv.getTotal().subtract(inv.getPaidAmount()), currency),
                    inv.getStatus() != InvoiceStatus.ISSUED
                            ? null
                            : PaymentStatus.of(inv.getPaidAmount(), inv.getTotal()),
                    inv.getStatus() == InvoiceStatus.ISSUED
                            && inv.getPaidAmount().compareTo(inv.getTotal()) < 0
                            && inv.getDueDate().isBefore(today),
                    paymentMap.getOrDefault(inv.getId(), List.of()).stream()
                            .map(p -> new InvoicePaymentResponse(
                                    p.paymentId(),
                                    p.paymentDate(),
                                    Money.scaled(p.amount(), currency),
                                    Money.scaled(p.fee(), currency)))
                            .toList(),
                    deliveredMap.get(inv.getId()),
                    inv.getVersion(),
                    inv.getCreatedAt(),
                    names.name(inv.getCreatedBy()),
                    inv.getUpdatedAt(),
                    names.name(inv.getUpdatedBy()));
        };
    }

    /** 消込した入金（請求書ごと、入金日順） */
    private record AllocatedPayment(
            UUID invoiceId, UUID paymentId, LocalDate paymentDate, BigDecimal amount, BigDecimal fee) {}

    private Map<UUID, List<AllocatedPayment>> payments(Collection<UUID> invoiceIds) {
        if (invoiceIds.isEmpty()) return Map.of();
        return jdbc.sql("""
                        select a.invoice_id, p.id as payment_id, p.payment_date, a.amount, a.fee
                        from payment_allocation a join payment p on p.id = a.payment_id
                        where a.invoice_id in (:ids) and a.deleted_at is null and p.deleted_at is null
                        order by p.payment_date, p.created_at""").param("ids", invoiceIds).query(AllocatedPayment.class).list().stream()
                .collect(Collectors.groupingBy(AllocatedPayment::invoiceId));
    }

    private record Delivered(UUID invoiceId, LocalDate deliveredOn) {}

    /** 請求書ごとの最後の送付日。送信に失敗・取消したメールは数えない（送信中は数える） */
    private Map<UUID, LocalDate> deliveredOn(Collection<UUID> invoiceIds) {
        if (invoiceIds.isEmpty()) return Map.of();
        return jdbc.sql("""
                        select d.invoice_id, max(d.delivered_on) as delivered_on
                        from invoice_delivery d left join sys.job j on j.id = d.job_id
                        where d.invoice_id in (:ids)
                          and (j.status is null or j.status not in ('FAILED', 'CANCELLED'))
                        group by d.invoice_id""").param("ids", invoiceIds).query(Delivered.class).list().stream()
                .collect(Collectors.toMap(Delivered::invoiceId, Delivered::deliveredOn));
    }

    /** 数量・時間は末尾の 0 を付けない */
    private static BigDecimal plain(BigDecimal v) {
        if (v == null) return null;
        var s = v.stripTrailingZeros();
        return s.scale() < 0 ? s.setScale(0, RoundingMode.UNNECESSARY) : s;
    }

    private static <T> Map<UUID, CodeName> codeNames(
            List<T> list, Function<T, UUID> id, Function<T, CodeName> codeName) {
        var result = new HashMap<UUID, CodeName>();
        list.forEach(t -> result.put(id.apply(t), codeName.apply(t)));
        return result;
    }

    private Invoice find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.invoiceNotFound"));
    }

    private Specification<Invoice> spec(InvoiceQuery q) {
        var specs = new ArrayList<Specification<Invoice>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) -> {
                var p = query.subquery(UUID.class);
                var partner = p.from(Partner.class);
                p.select(partner.get("id"))
                        .where(cb.or(
                                cb.like(cb.lower(partner.get("code")), like),
                                cb.like(cb.lower(partner.get("name")), like),
                                cb.like(cb.lower(partner.get("nameKana")), like),
                                cb.like(cb.lower(partner.get("shortName")), like)));
                var o = query.subquery(UUID.class);
                var order = o.from(SalesOrder.class);
                o.select(order.get("id")).where(cb.like(cb.lower(order.get("number")), like));
                return cb.or(
                        cb.like(cb.lower(root.get("number")), like),
                        cb.like(cb.lower(root.get("title")), like),
                        root.get("partnerId").in(p),
                        root.get("orderId").in(o));
            });
        }
        if (q.month() != null && !q.month().isBlank()) {
            var month = month(q.month()).atDay(1);
            specs.add((root, query, cb) -> cb.equal(root.get("billingMonth"), month));
        }
        if (q.partnerId() != null) specs.add((root, query, cb) -> cb.equal(root.get("partnerId"), q.partnerId()));
        if (q.orderId() != null) specs.add((root, query, cb) -> cb.equal(root.get("orderId"), q.orderId()));
        if (q.status() != null && !q.status().isBlank()) {
            InvoiceStatus status;
            try {
                status = InvoiceStatus.from(q.status());
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("error.badRequest");
            }
            specs.add((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        if (q.payment() != null && !q.payment().isBlank()) specs.add(paymentSpec(q.payment()));
        if (q.aiWhere() != null && !q.aiWhere().isBlank()) {
            // AI 条件：以用户的权限只读执行，换成 ID
            var ids = aiConditions.ids("invoices", q.aiWhere());
            specs.add((root, query, cb) ->
                    ids.isEmpty() ? cb.disjunction() : root.get("id").in(ids));
        }
        return Specification.allOf(specs);
    }

    /** 入金状況の絞り込み（確定した請求書のみ）。overdue は支払期限（業務時区の今日より前）を過ぎて残高あり */
    private Specification<Invoice> paymentSpec(String payment) {
        var today = LocalDate.now(clock.withZone(system.zone()));
        return (root, query, cb) -> {
            var issued = cb.equal(root.get("status"), InvoiceStatus.ISSUED);
            var paid = root.<BigDecimal>get("paidAmount");
            var total = root.<BigDecimal>get("total");
            return switch (payment) {
                case "unpaid" -> cb.and(issued, cb.lessThan(paid, total), cb.equal(paid, BigDecimal.ZERO));
                case "partial" -> cb.and(issued, cb.lessThan(paid, total), cb.greaterThan(paid, BigDecimal.ZERO));
                case "paid" -> cb.and(issued, cb.greaterThanOrEqualTo(paid, total));
                case "overdue" -> cb.and(issued, cb.lessThan(paid, total), cb.lessThan(root.get("dueDate"), today));
                case "outstanding" -> cb.and(issued, cb.lessThan(paid, total));
                default -> throw ApiException.badRequest("error.badRequest");
            };
        };
    }
}
