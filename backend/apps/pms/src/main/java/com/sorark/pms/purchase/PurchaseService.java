package com.sorark.pms.purchase;

import com.sorark.pms.ai.AiConditionFilter;
import com.sorark.pms.company.CompanyService;
import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.order.ContractType;
import com.sorark.pms.order.OrderDtos.CodeName;
import com.sorark.pms.order.OrderUnit;
import com.sorark.pms.order.SalesOrder;
import com.sorark.pms.order.SalesOrderLine;
import com.sorark.pms.order.SalesOrderRepository;
import com.sorark.pms.order.Settlement;
import com.sorark.pms.partner.Partner;
import com.sorark.pms.partner.PartnerContact;
import com.sorark.pms.partner.PartnerContactRepository;
import com.sorark.pms.partner.PartnerRepository;
import com.sorark.pms.project.Project;
import com.sorark.pms.project.ProjectRepository;
import com.sorark.pms.purchase.PurchaseDtos.MarginLine;
import com.sorark.pms.purchase.PurchaseDtos.MarginResponse;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseApproval;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseLineRequest;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseLineResponse;
import com.sorark.pms.purchase.PurchaseDtos.PurchasePayload;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseQuery;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseRequest;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseResponse;
import com.sorark.pms.purchase.PurchaseDtos.SalesLineRef;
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
import com.sorark.raku.system.file.FileDtos.FileResponse;
import com.sorark.raku.system.file.FileService;
import com.sorark.raku.system.user.UserNames;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Currency;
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
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 発注。下書きを登録し、承認（purchase:approve）されると発注済みになって注文書 PDF を保存する。
 * 発注済み・完了の発注で注文書に載る内容（発注先・件名・期間・金額・明細・支払条件など）を変えると下書きに戻り、再承認が必要。
 *
 * <p>番号は登録日の年ごとの連番、金額（税抜）は明細の単価 × 数量を通貨の小数位で切り捨てて合計する。
 *
 * <p>参照先（発注先・受注・部署・社員・ファイル・受注明細）は、新しく指定した値だけ検査する（後から取引停止・退職になっても他の項目は保存できるように）。
 * 粗利は受注明細との対応から計算する（受注単価 − 発注単価、受注金額 − 発注金額）。
 */
@Service
@Transactional(readOnly = true)
public class PurchaseService {

    private static final Set<String> SORTABLE =
            Set.of("number", "orderDate", "startDate", "endDate", "amount", "createdAt", "updatedAt");

    /** 承認済み（発注済み・完了）の状態 */
    private static final Set<PurchaseStatus> APPROVED = Set.of(PurchaseStatus.ORDERED, PurchaseStatus.COMPLETED);

    /** 明細金額の端数処理（業務規則：切り捨て、受注と同じ） */
    private static final RoundingMode LINE_ROUNDING = RoundingMode.DOWN;

    /** numeric(15,2) の上限 */
    private static final BigDecimal MAX_AMOUNT = new BigDecimal("10000000000000");

    private static final BigDecimal HUNDRED = BigDecimal.valueOf(100);

    private final PurchaseOrderRepository repository;
    private final SalesOrderRepository salesOrders;
    private final PartnerRepository partners;
    private final DeptRepository depts;
    private final EmployeeRepository employees;
    private final FileService files;
    private final Currencies currencies;
    private final UserNames userNames;
    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final Clock clock;
    private final AiConditionFilter aiConditions;
    private final PartnerContactRepository contacts;
    private final PurchaseDeliveryRepository deliveries;
    private final PurchasePdfRenderer pdfRenderer;
    private final CompanyService company;
    private final ApprovalService approvals;
    private final ProjectRepository projects;

    /** ApprovalService は承認申請の handler（→ PurchaseService）を持つので、循環しないよう遅延取得する */
    public PurchaseService(
            PurchaseOrderRepository repository,
            SalesOrderRepository salesOrders,
            PartnerRepository partners,
            DeptRepository depts,
            EmployeeRepository employees,
            FileService files,
            Currencies currencies,
            UserNames userNames,
            JdbcClient jdbc,
            RakuSystemProperties system,
            Clock clock,
            AiConditionFilter aiConditions,
            PartnerContactRepository contacts,
            PurchaseDeliveryRepository deliveries,
            PurchasePdfRenderer pdfRenderer,
            CompanyService company,
            @Lazy ApprovalService approvals,
            ProjectRepository projects) {
        this.projects = projects;
        this.repository = repository;
        this.salesOrders = salesOrders;
        this.partners = partners;
        this.depts = depts;
        this.employees = employees;
        this.files = files;
        this.currencies = currencies;
        this.userNames = userNames;
        this.jdbc = jdbc;
        this.system = system;
        this.clock = clock;
        this.aiConditions = aiConditions;
        this.contacts = contacts;
        this.deliveries = deliveries;
        this.pdfRenderer = pdfRenderer;
        this.company = company;
        this.approvals = approvals;
    }

    public PageResult<PurchaseResponse> list(PurchaseQuery q) {
        var sort = q.sort() == null || q.sort().isBlank() ? "number.desc" : q.sort();
        var page = repository.findAll(spec(q), Pageables.of(q.page(), q.pageSize(), sort, SORTABLE));
        var toResponse = responses(page.getContent());
        return PageResult.of(page, toResponse::apply);
    }

    public PurchaseResponse get(UUID id) {
        var order = find(id);
        return responses(List.of(order)).apply(order);
    }

    @Transactional
    public PurchaseResponse create(PurchaseRequest request) {
        var r = withPartnerTerms(request.normalized());
        // 発注済みにするのは承認（下書き → 申請 → 承認）
        if (r.status() != PurchaseStatus.DRAFT)
            throw ApiException.badRequest("error.purchaseNeedsApproval").withField("status");
        var currency = currencies.resolve(r.currency());
        var projectId = validate(r, currency, null);
        var lines = lines(r, currency, List.of());
        var order = repository.save(new PurchaseOrder(
                nextNumber((r.orderDate() != null ? r.orderDate() : r.startDate()).getYear()),
                header(r, projectId, currency, lines, r.status(), draftOrderDate(r)),
                lines,
                r.files()));
        repository.flush();
        return responses(List.of(order)).apply(order);
    }

    /**
     * 更新。取消した発注・承認中の発注は変更できない。下書きは下書きか取消にだけでき、発注済み・完了で注文書に載る内容を変えると下書きに戻る
     * （備考・添付・部署・担当者・状態（発注済み ⇄ 完了・取消）の変更は承認不要）。
     */
    @Transactional
    public PurchaseResponse update(UUID id, PurchaseRequest request) {
        var r = request.normalized();
        var order = find(id);
        OptimisticLock.check(r.version(), order.getVersion());
        if (order.getStatus() == PurchaseStatus.CANCELLED) throw ApiException.conflict("error.purchaseCancelled");
        var approval = activeApproval(id);
        if (approval != null && approval.status() == ApprovalStatus.PENDING)
            throw ApiException.conflict("error.purchaseInApproval");
        var currency = currencies.resolve(r.currency());
        var projectId = validate(r, currency, order);
        var lines = lines(r, currency, order.getLines());

        var status = r.status();
        var orderDate = order.getOrderDate();
        if (order.getStatus() == PurchaseStatus.DRAFT) {
            if (status != PurchaseStatus.DRAFT && status != PurchaseStatus.CANCELLED)
                throw ApiException.badRequest("error.purchaseNeedsApproval").withField("status");
            orderDate = draftOrderDate(r);
        } else if (status != PurchaseStatus.CANCELLED) {
            var next = header(r, projectId, currency, lines, status, orderDate);
            var changed = !next.essential().equals(order.header().essential())
                    || !content(lines).equals(content(order.getLines()));
            if (changed || status == PurchaseStatus.DRAFT) {
                status = PurchaseStatus.DRAFT;
                orderDate = null;
            }
        }
        order.update(header(r, projectId, currency, lines, status, orderDate), lines, r.files());
        repository.flush(); // 让返回的 version 是更新后的值
        return responses(List.of(order)).apply(order);
    }

    /** 下書きに入力した発注日（過去の発注の後日登録用）。今日より後は不可 */
    private LocalDate draftOrderDate(PurchaseRequest r) {
        if (r.orderDate() != null && r.orderDate().isAfter(today()))
            throw ApiException.badRequest("error.purchaseOrderDateFuture").withField("orderDate");
        return r.orderDate();
    }

    @Transactional
    public void delete(UUID id, long version) {
        var order = find(id);
        OptimisticLock.check(version, order.getVersion());
        // 進行中の承認申請があれば、取下げてから削除する
        if (activeApproval(id) != null) throw ApiException.conflict("error.purchaseInApproval");
        // 仕入を登録した発注は削除できない（取消にする）
        if (jdbc.sql("select exists (select 1 from supplier_bill where purchase_order_id = :id and deleted_at is null)")
                .param("id", id)
                .query(Boolean.class)
                .single()) throw ApiException.conflict("error.purchaseHasBills");
        repository.delete(order);
    }

    /** 注文書に載る明細の内容（明細 ID は含まない） */
    private static List<PurchaseOrderLine> content(List<PurchaseOrderLine> lines) {
        return lines.stream()
                .map(l -> new PurchaseOrderLine(
                        null,
                        l.item(),
                        l.employeeId(),
                        l.unit(),
                        l.unitPrice(),
                        l.quantity(),
                        l.amount(),
                        l.startDate(),
                        l.endDate(),
                        l.settlement(),
                        l.lowerHours(),
                        l.upperHours(),
                        l.excessRate(),
                        l.deductionRate(),
                        l.salesLineId(),
                        l.note()))
                .toList();
    }

    /** 新建で支払条件が空のときは発注先の設定を使う */
    private PurchaseRequest withPartnerTerms(PurchaseRequest r) {
        if (r.closingDay() != null || r.paymentMonth() != null || r.paymentDay() != null) return r;
        var partner = partners.findById(r.partnerId()).orElse(null);
        if (partner == null) return r; // validate で 400
        return new PurchaseRequest(
                r.partnerId(),
                r.contactId(),
                r.salesOrderId(),
                r.projectId(),
                r.title(),
                r.contractType(),
                r.status(),
                r.orderDate(),
                r.startDate(),
                r.endDate(),
                r.deptId(),
                r.ownerId(),
                r.currency(),
                r.lines(),
                r.files(),
                partner.getClosingDay(),
                partner.getPaymentMonth(),
                partner.getPaymentDay(),
                r.note(),
                r.version());
    }

    // ---------------------------------------------------------------- 承認

    /** 承認申請（発注済みにするのは purchase:approve を持つ人の承認） */
    @Transactional
    public ApprovalResponse submit(UUID id, long version) {
        find(id);
        return approvals.submit(PurchaseOrderApproval.TYPE, new PurchasePayload(id, version));
    }

    /** 差し戻し後の再申請：修正後の最新の発注で申請し直す */
    @Transactional
    public ApprovalResponse resubmit(UUID approvalId, long version) {
        var current = approvals.payload(approvalId, PurchasePayload.class);
        var order = find(current.purchaseId());
        return approvals.resubmit(approvalId, version, new PurchasePayload(order.getId(), order.getVersion()));
    }

    /** 申請・再申請時の検査：申請時の版本号で、下書き、発注先が協力会社であること */
    void checkSubmittable(PurchasePayload p) {
        var order = find(p.purchaseId());
        OptimisticLock.check(p.purchaseVersion(), order.getVersion());
        if (order.getStatus() != PurchaseStatus.DRAFT) throw ApiException.conflict("error.purchaseNotDraft");
        var partner = partners.findById(order.getPartnerId()).orElse(null);
        if (partner == null || !partner.isSupplier()) throw ApiException.badRequest("error.partnerNotSupplier");
    }

    /** 申請一覧の概要：発注番号 発注先 件名 */
    /** 承認者を決める部署：発注の部署 */
    UUID approvalDept(PurchasePayload p) {
        return find(p.purchaseId()).getDeptId();
    }

    String summary(PurchasePayload p) {
        var order = find(p.purchaseId());
        var partner =
                partners.findById(order.getPartnerId()).map(Partner::getName).orElse("");
        return order.getNumber() + " " + partner + " " + order.getTitle();
    }

    /** 承認されたとき：申請後に発注が変更・削除されていたら発注済みにしない。発注日は下書きで入力した日（なければ承認日）、注文書 PDF を保存する */
    void approved(PurchasePayload p, UUID applicant) {
        var order = repository
                .findById(p.purchaseId())
                .orElseThrow(() -> ApiException.conflict("error.approvalTargetChanged"));
        if (order.getVersion() != p.purchaseVersion() || order.getStatus() != PurchaseStatus.DRAFT)
            throw ApiException.conflict("error.approvalTargetChanged");
        approve(order, order.getOrderDate() != null ? order.getOrderDate() : today(), applicant);
    }

    /** 承認を経ずに発注済みにする（演示数据用、発注日を指定） */
    @Transactional
    public PurchaseResponse approveDirectly(UUID id, LocalDate orderDate, UUID applicant) {
        var order = find(id);
        if (order.getStatus() != PurchaseStatus.DRAFT) throw ApiException.conflict("error.purchaseNotDraft");
        approve(order, orderDate, applicant);
        return responses(List.of(order)).apply(order);
    }

    private void approve(PurchaseOrder order, LocalDate orderDate, UUID applicant) {
        order.approve(orderDate, clock.instant(), applicant);
        repository.flush();
        storePdf(order);
    }

    private PurchaseApproval activeApproval(UUID id) {
        var key = PurchaseOrderApproval.subjectKey(id);
        var ref = approvals.active(PurchaseOrderApproval.TYPE, List.of(key)).get(key);
        return ref == null ? null : new PurchaseApproval(ref.id(), ref.status());
    }

    // ---------------------------------------------------------------- 注文書 PDF

    /** PDF（ファイル名と内容） */
    public record Pdf(String filename, byte[] content) {}

    /** 承認済み（発注済み・完了・取消）は承認時に保存した原本、下書きはその場で作るプレビュー（透かし入り） */
    @Transactional
    public Pdf pdf(UUID id) {
        var order = find(id);
        if (order.getStatus() == PurchaseStatus.DRAFT || order.getOrderedAt() == null) {
            var response = responses(List.of(order)).apply(order);
            return new Pdf(
                    PurchasePdfRenderer.filename(response),
                    pdfRenderer.render(response, addressee(order), company.get(), true));
        }
        var stored = storedPdf(order);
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

    @Transactional
    StoredPdf storedPdf(UUID id) {
        return storedPdf(find(id));
    }

    private StoredPdf storedPdf(PurchaseOrder order) {
        if (order.getPdfFileId() == null) storePdf(order);
        var response = responses(List.of(order)).apply(order);
        return new StoredPdf(order.getPdfFileId(), PurchasePdfRenderer.filename(response));
    }

    /** 承認した内容（宛名・自社情報はこの時点のもの）で PDF を作り、文件模块に保存して発注に記録する */
    private void storePdf(PurchaseOrder order) {
        var response = responses(List.of(order)).apply(order);
        var bytes = pdfRenderer.render(response, addressee(order), company.get(), false);
        var saved = files.store(
                PurchasePdfRenderer.filename(response),
                new java.io.ByteArrayInputStream(bytes),
                bytes.length,
                order.getOrderedBy());
        order.attachPdf(saved.id());
        repository.flush();
    }

    /** 注文書の宛名：発注先と先方担当者（現在の登録内容） */
    private PurchasePdfRenderer.Addressee addressee(PurchaseOrder order) {
        var partner = partners.findById(order.getPartnerId()).orElse(null);
        var contact = order.getContactId() == null
                ? null
                : contacts.findById(order.getContactId()).orElse(null);
        return new PurchasePdfRenderer.Addressee(
                partner == null ? "" : partner.getName(),
                partner == null ? null : partner.getPostalCode(),
                partner == null ? null : partner.getAddress(),
                contact == null ? null : contact.getName());
    }

    private LocalDate today() {
        return LocalDate.now(clock.withZone(system.zone()));
    }

    /** 受注の粗利：受注金額 − 取消以外の発注の金額（受注明細ごとの内訳つき） */
    public MarginResponse margin(UUID salesOrderId) {
        var sales = salesOrders.findById(salesOrderId).orElseThrow(() -> ApiException.notFound("error.orderNotFound"));
        var currency = sales.getCurrency();
        var purchases = repository.findAllBySalesOrderIdOrderByNumber(salesOrderId).stream()
                .filter(p -> p.getStatus() != PurchaseStatus.CANCELLED)
                .toList();
        var bySalesLine = new HashMap<UUID, BigDecimal>();
        var purchaseTotal = BigDecimal.ZERO;
        for (var p : purchases) {
            purchaseTotal = purchaseTotal.add(p.getAmount());
            for (var l : p.getLines())
                if (l.salesLineId() != null) bySalesLine.merge(l.salesLineId(), l.amount(), BigDecimal::add);
        }
        var employeeMap = codeNames(
                employees.findAllById(sales.getLines().stream()
                        .map(SalesOrderLine::employeeId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet())),
                Employee::getId,
                e -> new CodeName(e.getCode(), e.getName()));
        var lines = sales.getLines().stream()
                .map(l -> {
                    var purchased = bySalesLine.getOrDefault(l.lineId(), BigDecimal.ZERO);
                    var profit = l.amount().subtract(purchased);
                    return new MarginLine(
                            l.lineId(),
                            l.item(),
                            l.employeeId() == null ? null : employeeMap.get(l.employeeId()),
                            Money.scaled(l.amount(), currency),
                            Money.scaled(purchased, currency),
                            Money.scaled(profit, currency),
                            rate(profit, l.amount()));
                })
                .toList();
        var profit = sales.getAmount().subtract(purchaseTotal);
        return new MarginResponse(
                salesOrderId,
                currency,
                Money.scaled(sales.getAmount(), currency),
                Money.scaled(purchaseTotal, currency),
                Money.scaled(profit, currency),
                rate(profit, sales.getAmount()),
                lines);
    }

    /** 粗利率（%、小数 1 位、四捨五入）。分母が 0 のときは null */
    private static BigDecimal rate(BigDecimal profit, BigDecimal base) {
        if (base == null || base.signum() == 0) return null;
        return profit.multiply(HUNDRED).divide(base, 1, RoundingMode.HALF_UP);
    }

    // ---------------------------------------------------------------- 検査・計算

    /** 业务规则检查（各错误显示在对应输入项下）。current 为空表示新建。返回保存するプロジェクト */
    private UUID validate(PurchaseRequest r, Currency currency, PurchaseOrder current) {
        if (current == null || !r.partnerId().equals(current.getPartnerId())) {
            var partner = partners.findById(r.partnerId())
                    .orElseThrow(() ->
                            ApiException.badRequest("error.partnerNotFound").withField("partnerId"));
            if (!partner.isSupplier())
                throw ApiException.badRequest("error.partnerNotSupplier").withField("partnerId");
        }
        if ((current == null || !r.deptId().equals(current.getDeptId())) && !depts.existsById(r.deptId()))
            throw ApiException.badRequest("error.deptNotFound").withField("deptId");
        if ((current == null || !r.ownerId().equals(current.getOwnerId())) && !employees.existsById(r.ownerId()))
            throw ApiException.badRequest("error.employeeNotFound").withField("ownerId");
        if (r.endDate().isBefore(r.startDate()))
            throw ApiException.badRequest("error.orderEndBeforeStart").withField("endDate");
        var partnerChanged = current == null || !r.partnerId().equals(current.getPartnerId());
        if (r.contactId() != null
                && (partnerChanged || !r.contactId().equals(current.getContactId()))
                && contacts.findById(r.contactId())
                        .filter(c -> c.getPartnerId().equals(r.partnerId()))
                        .isEmpty())
            throw ApiException.badRequest("error.contactNotFound").withField("contactId");
        var terms = new Integer[] {r.closingDay(), r.paymentMonth(), r.paymentDay()};
        var termFields = new String[] {"closingDay", "paymentMonth", "paymentDay"};
        var given = java.util.Arrays.stream(terms).filter(Objects::nonNull).count();
        if (given > 0 && given < 3)
            for (int i = 0; i < terms.length; i++)
                if (terms[i] == null)
                    throw ApiException.badRequest("error.paymentTermsIncomplete")
                            .withField(termFields[i]);

        // 受注：新しく指定したときは存在を確認。通貨は受注と同じ
        SalesOrder sales = null;
        if (r.salesOrderId() != null) {
            var changed = current == null || !r.salesOrderId().equals(current.getSalesOrderId());
            sales = salesOrders.findById(r.salesOrderId()).orElse(null);
            if (sales == null && changed)
                throw ApiException.badRequest("error.orderNotFound").withField("salesOrderId");
            if (sales != null && !sales.getCurrency().equals(currency))
                throw ApiException.badRequest("error.purchaseCurrencyMismatch").withField("currency");
        }
        var projectId = projectOf(r, sales, current);

        // 新しく指定した要員・受注明細だけ確認する
        var knownEmployees = new HashSet<UUID>();
        var knownSalesLines = new HashSet<UUID>();
        if (current != null) {
            current.getLines().forEach(l -> {
                if (l.employeeId() != null) knownEmployees.add(l.employeeId());
                if (l.salesLineId() != null && Objects.equals(r.salesOrderId(), current.getSalesOrderId()))
                    knownSalesLines.add(l.salesLineId());
            });
        }
        var salesLineIds = sales == null
                ? Set.<UUID>of()
                : sales.getLines().stream().map(SalesOrderLine::lineId).collect(Collectors.toSet());
        var requested = r.lines().stream()
                .map(PurchaseLineRequest::employeeId)
                .filter(e -> e != null && !knownEmployees.contains(e))
                .collect(Collectors.toSet());
        var existing = requested.isEmpty()
                ? Set.<UUID>of()
                : employees.findAllById(requested).stream().map(Employee::getId).collect(Collectors.toSet());
        for (int i = 0; i < r.lines().size(); i++) {
            var line = r.lines().get(i);
            if (requested.contains(line.employeeId()) && !existing.contains(line.employeeId()))
                throw ApiException.badRequest("error.employeeNotFound").withField(field(i, "employeeId"));
            if (line.salesLineId() != null) {
                if (r.salesOrderId() == null)
                    throw ApiException.badRequest("error.salesLineWithoutOrder").withField(field(i, "salesLineId"));
                if (!knownSalesLines.contains(line.salesLineId()) && !salesLineIds.contains(line.salesLineId()))
                    throw ApiException.badRequest("error.salesLineNotFound").withField(field(i, "salesLineId"));
            }
            validateLine(r, line, i);
        }

        var knownFiles = current == null ? Set.<UUID>of() : Set.copyOf(current.getFileIds());
        var added = r.files().stream().filter(f -> !knownFiles.contains(f)).toList();
        if (!added.isEmpty()
                && files.list(added, SecurityContextHolder.getContext().getAuthentication())
                                .size()
                        != added.size())
            throw ApiException.badRequest("error.fileNotFound").withField("files");
        return projectId;
    }

    /**
     * プロジェクト：受注があれば受注のプロジェクト（違うプロジェクトを指定すると 400）、なければ指定したもの（社内プロジェクトも可）。
     * 受注が削除済みで変えていないときは今のまま
     */
    private UUID projectOf(PurchaseRequest r, SalesOrder sales, PurchaseOrder current) {
        if (sales != null) {
            if (r.projectId() != null && !r.projectId().equals(sales.getProjectId()))
                throw ApiException.badRequest("error.purchaseOrderProject").withField("projectId");
            return sales.getProjectId();
        }
        if (r.salesOrderId() != null) return current.getProjectId();
        if (r.projectId() != null
                && (current == null || !r.projectId().equals(current.getProjectId()))
                && !projects.existsById(r.projectId()))
            throw ApiException.badRequest("error.projectNotFound").withField("projectId");
        return r.projectId();
    }

    private void validateLine(PurchaseRequest r, PurchaseLineRequest line, int i) {
        var start = line.startDate() != null ? line.startDate() : r.startDate();
        var end = line.endDate() != null ? line.endDate() : r.endDate();
        if (line.startDate() != null && (start.isBefore(r.startDate()) || start.isAfter(r.endDate())))
            throw ApiException.badRequest("error.linePeriodOutside").withField(field(i, "startDate"));
        if (line.endDate() != null && (end.isBefore(r.startDate()) || end.isAfter(r.endDate())))
            throw ApiException.badRequest("error.linePeriodOutside").withField(field(i, "endDate"));
        if (end.isBefore(start))
            throw ApiException.badRequest("error.orderEndBeforeStart").withField(field(i, "endDate"));

        if (line.settlement() != Settlement.RANGE) return;
        if (line.unit() != OrderUnit.MONTH)
            throw ApiException.badRequest("error.settlementMonthOnly").withField(field(i, "settlement"));
        var required = new Object[] {line.lowerHours(), line.upperHours(), line.excessRate(), line.deductionRate()};
        var names = new String[] {"lowerHours", "upperHours", "excessRate", "deductionRate"};
        for (int k = 0; k < required.length; k++)
            if (required[k] == null)
                throw ApiException.badRequest("validation.required").withField(field(i, names[k]));
        if (line.upperHours().compareTo(line.lowerHours()) <= 0)
            throw ApiException.badRequest("error.settlementHours").withField(field(i, "upperHours"));
    }

    /** 明細：金額を計算し、既存の明細 ID を引き継ぐ（同じ ID が二度来たら二つ目以降は新しい明細） */
    private List<PurchaseOrderLine> lines(PurchaseRequest r, Currency currency, List<PurchaseOrderLine> current) {
        var ids = current.stream().map(PurchaseOrderLine::lineId).collect(Collectors.toSet());
        var used = new HashSet<UUID>();
        var result = new ArrayList<PurchaseOrderLine>();
        for (int i = 0; i < r.lines().size(); i++) {
            var l = r.lines().get(i);
            requireScale(l.unitPrice(), currency, field(i, "unitPrice"));
            requireScale(l.excessRate(), currency, field(i, "excessRate"));
            requireScale(l.deductionRate(), currency, field(i, "deductionRate"));
            var amount = Money.round(l.unitPrice().multiply(l.quantity()), currency, LINE_ROUNDING);
            if (amount.compareTo(MAX_AMOUNT) >= 0)
                throw ApiException.badRequest("validation.amount").withField(field(i, "quantity"));
            var id = l.id() != null && ids.contains(l.id()) && used.add(l.id()) ? l.id() : UUID.randomUUID();
            result.add(new PurchaseOrderLine(
                    id,
                    l.item(),
                    l.employeeId(),
                    l.unit(),
                    l.unitPrice(),
                    l.quantity(),
                    amount,
                    l.startDate(),
                    l.endDate(),
                    l.settlement(),
                    l.lowerHours(),
                    l.upperHours(),
                    l.excessRate(),
                    l.deductionRate(),
                    l.salesLineId(),
                    l.note()));
        }
        return result;
    }

    private static PurchaseOrder.Header header(
            PurchaseRequest r,
            UUID projectId,
            Currency currency,
            List<PurchaseOrderLine> lines,
            PurchaseStatus status,
            LocalDate orderDate) {
        var total = lines.stream().map(PurchaseOrderLine::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (total.compareTo(MAX_AMOUNT) >= 0)
            throw ApiException.badRequest("error.orderAmountTooLarge").withField("lines");
        return new PurchaseOrder.Header(
                r.partnerId(),
                r.contactId(),
                r.salesOrderId(),
                projectId,
                r.title(),
                r.contractType(),
                status,
                orderDate,
                r.startDate(),
                r.endDate(),
                r.deptId(),
                r.ownerId(),
                currency,
                total,
                r.closingDay(),
                r.paymentMonth(),
                r.paymentDay(),
                r.note());
    }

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

    /** H2026-0001 形式：登録日（業務時区）の年ごとの連番（同時登録でも重複しない） */
    /** 番号の年は業務日付（@param year）の年。登録した日の年ではない */
    private String nextNumber(int year) {
        var no = jdbc.sql("""
                        insert into purchase_order_number (year, last_no) values (:year, 1)
                        on conflict (year) do update set last_no = purchase_order_number.last_no + 1
                        returning last_no""").param("year", year).query(Integer.class).single();
        return "H%d-%04d".formatted(year, no);
    }

    // ---------------------------------------------------------------- 响应

    private Function<PurchaseOrder, PurchaseResponse> responses(Collection<PurchaseOrder> orders) {
        var partnerMap = codeNames(
                partners.findAllById(ids(orders, o -> List.of(o.getPartnerId()))),
                Partner::getId,
                p -> new CodeName(p.getCode(), p.getName()));
        var salesList = salesOrders.findAllById(ids(orders, o -> {
            var list = new ArrayList<UUID>();
            list.add(o.getSalesOrderId());
            return list;
        }));
        var salesMap = codeNames(salesList, SalesOrder::getId, s -> new CodeName(s.getNumber(), s.getTitle()));
        var projectMap = codeNames(
                projects.findAllById(ids(orders, o -> {
                    var list = new ArrayList<UUID>();
                    list.add(o.getProjectId());
                    return list;
                })),
                Project::getId,
                p -> new CodeName(p.getNumber(), p.getName()));
        // 受注明細（発注の受注の明細だけ）：受注 ID → 明細 ID → 明細
        var salesLines = new HashMap<UUID, Map<UUID, SalesOrderLine>>();
        salesList.forEach(s -> {
            var m = new LinkedHashMap<UUID, SalesOrderLine>();
            s.getLines().forEach(l -> m.put(l.lineId(), l));
            salesLines.put(s.getId(), m);
        });
        var deptMap = codeNames(
                depts.findAllById(ids(orders, o -> List.of(o.getDeptId()))),
                d -> d.getId(),
                d -> new CodeName(d.getCode(), d.getName()));
        var employeeIds = ids(orders, o -> {
            var list = new ArrayList<UUID>();
            list.add(o.getOwnerId());
            o.getLines().forEach(l -> list.add(l.employeeId()));
            return list;
        });
        var employeeMap = codeNames(
                employees.findAllById(employeeIds), Employee::getId, e -> new CodeName(e.getCode(), e.getName()));
        var fileIds = ids(orders, PurchaseOrder::getFileIds);
        var fileMap = fileIds.isEmpty()
                ? Map.<UUID, FileResponse>of()
                : files
                        .list(
                                List.copyOf(fileIds),
                                SecurityContextHolder.getContext().getAuthentication())
                        .stream()
                        .collect(Collectors.toMap(FileResponse::id, f -> f));
        var names = userNames.of(orders);
        var contactMap = contacts
                .findAllById(ids(orders, o -> {
                    var list = new ArrayList<UUID>();
                    list.add(o.getContactId());
                    return list;
                }))
                .stream()
                .collect(Collectors.toMap(PartnerContact::getId, PartnerContact::getName));
        var approvalMap = approvals.active(
                PurchaseOrderApproval.TYPE,
                orders.stream()
                        .map(o -> PurchaseOrderApproval.subjectKey(o.getId()))
                        .toList());
        var deliveredMap = deliveredOn(orders.stream().map(PurchaseOrder::getId).toList());
        var orderedByNames = userNames.ofIds(ids(orders, o -> {
            var list = new ArrayList<UUID>();
            list.add(o.getOrderedBy());
            return list;
        }));
        return o -> {
            var currency = o.getCurrency();
            var related = o.getSalesOrderId() == null
                    ? Map.<UUID, SalesOrderLine>of()
                    : salesLines.getOrDefault(o.getSalesOrderId(), Map.of());
            var lines = o.getLines().stream()
                    .map(l -> {
                        var sl = l.salesLineId() == null ? null : related.get(l.salesLineId());
                        BigDecimal margin = null;
                        BigDecimal marginRate = null;
                        if (sl != null && sl.unit() == l.unit()) {
                            margin = sl.unitPrice().subtract(l.unitPrice());
                            marginRate = rate(margin, sl.unitPrice());
                        }
                        return new PurchaseLineResponse(
                                l.lineId(),
                                l.item(),
                                l.employeeId(),
                                l.employeeId() == null ? null : employeeMap.get(l.employeeId()),
                                l.unit(),
                                Money.scaled(l.unitPrice(), currency),
                                plain(l.quantity()),
                                Money.scaled(l.amount(), currency),
                                l.startDate(),
                                l.endDate(),
                                l.settlement(),
                                plain(l.lowerHours()),
                                plain(l.upperHours()),
                                Money.scaled(l.excessRate(), currency),
                                Money.scaled(l.deductionRate(), currency),
                                l.salesLineId(),
                                sl == null
                                        ? null
                                        : new SalesLineRef(
                                                sl.item(), sl.unit(), Money.scaled(sl.unitPrice(), currency)),
                                Money.scaled(margin, currency),
                                marginRate,
                                l.note());
                    })
                    .toList();
            var approval = approvalMap.get(PurchaseOrderApproval.subjectKey(o.getId()));
            return new PurchaseResponse(
                    o.getId(),
                    o.getNumber(),
                    o.getPartnerId(),
                    partnerMap.get(o.getPartnerId()),
                    o.getContactId(),
                    o.getContactId() == null ? null : contactMap.get(o.getContactId()),
                    o.getSalesOrderId(),
                    o.getSalesOrderId() == null ? null : salesMap.get(o.getSalesOrderId()),
                    o.getProjectId(),
                    o.getProjectId() == null ? null : projectMap.get(o.getProjectId()),
                    o.getTitle(),
                    o.getContractType(),
                    o.getStatus(),
                    o.getOrderDate(),
                    o.getStartDate(),
                    o.getEndDate(),
                    o.getDeptId(),
                    deptMap.get(o.getDeptId()),
                    o.getOwnerId(),
                    employeeMap.get(o.getOwnerId()),
                    currency,
                    Money.scaled(o.getAmount(), currency),
                    lines,
                    o.getFileIds().stream()
                            .map(fileMap::get)
                            .filter(Objects::nonNull)
                            .toList(),
                    o.getClosingDay(),
                    o.getPaymentMonth(),
                    o.getPaymentDay(),
                    PaymentTermsWarning.of(o.getClosingDay(), o.getPaymentMonth(), o.getPaymentDay()),
                    approval == null ? null : new PurchaseApproval(approval.id(), approval.status()),
                    o.getOrderedAt(),
                    orderedByNames.name(o.getOrderedBy()),
                    deliveredMap.get(o.getId()),
                    o.getNote(),
                    o.getVersion(),
                    o.getCreatedAt(),
                    names.name(o.getCreatedBy()),
                    o.getUpdatedAt(),
                    names.name(o.getUpdatedBy()));
        };
    }

    private record Delivered(UUID purchaseOrderId, LocalDate deliveredOn) {}

    /** 発注ごとの最後の送付日。送信に失敗・取消したメールは数えない（送信中は数える） */
    private Map<UUID, LocalDate> deliveredOn(Collection<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        return jdbc.sql("""
                        select d.purchase_order_id, max(d.delivered_on) as delivered_on
                        from purchase_order_delivery d left join sys.job j on j.id = d.job_id
                        where d.purchase_order_id in (:ids)
                          and (j.status is null or j.status not in ('FAILED', 'CANCELLED'))
                        group by d.purchase_order_id""").param("ids", ids).query(Delivered.class).list().stream()
                .collect(Collectors.toMap(Delivered::purchaseOrderId, Delivered::deliveredOn));
    }

    /** 数量・時間は末尾の 0 を付けない（1.00 → 1、160.0 → 160、0.50 → 0.5） */
    private static BigDecimal plain(BigDecimal v) {
        if (v == null) return null;
        var s = v.stripTrailingZeros();
        return s.scale() < 0 ? s.setScale(0, RoundingMode.UNNECESSARY) : s;
    }

    private static Set<UUID> ids(Collection<PurchaseOrder> orders, Function<PurchaseOrder, Collection<UUID>> f) {
        return orders.stream()
                .flatMap(o -> f.apply(o).stream())
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
    }

    private static <T> Map<UUID, CodeName> codeNames(
            List<T> list, Function<T, UUID> id, Function<T, CodeName> codeName) {
        var result = new HashMap<UUID, CodeName>();
        list.forEach(t -> result.put(id.apply(t), codeName.apply(t)));
        return result;
    }

    private PurchaseOrder find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.purchaseNotFound"));
    }

    private Specification<PurchaseOrder> spec(PurchaseQuery q) {
        var specs = new ArrayList<Specification<PurchaseOrder>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) -> {
                // 発注先（コード・名称・カナ・略称）でも探せる
                var sub = query.subquery(UUID.class);
                var p = sub.from(Partner.class);
                sub.select(p.get("id"))
                        .where(cb.or(
                                cb.like(cb.lower(p.get("code")), like),
                                cb.like(cb.lower(p.get("name")), like),
                                cb.like(cb.lower(p.get("nameKana")), like),
                                cb.like(cb.lower(p.get("shortName")), like)));
                // 担当者（社員のコード・氏名・カナ）でも探せる（AI 筛选は担当者の下拉框を設定できないため）
                var owners = query.subquery(UUID.class);
                var e = owners.from(Employee.class);
                owners.select(e.get("id"))
                        .where(cb.or(
                                cb.like(cb.lower(e.get("code")), like),
                                cb.like(cb.lower(e.get("name")), like),
                                cb.like(cb.lower(e.get("nameKana")), like)));
                // 受注番号でも探せる
                var sales = query.subquery(UUID.class);
                var s = sales.from(SalesOrder.class);
                sales.select(s.get("id")).where(cb.like(cb.lower(s.get("number")), like));
                return cb.or(
                        cb.like(cb.lower(root.get("number")), like),
                        cb.like(cb.lower(root.get("title")), like),
                        root.get("partnerId").in(sub),
                        root.get("ownerId").in(owners),
                        root.get("salesOrderId").in(sales));
            });
        }
        if (q.partnerId() != null) specs.add((root, query, cb) -> cb.equal(root.get("partnerId"), q.partnerId()));
        if (q.salesOrderId() != null)
            specs.add((root, query, cb) -> cb.equal(root.get("salesOrderId"), q.salesOrderId()));
        if (q.projectId() != null) specs.add((root, query, cb) -> cb.equal(root.get("projectId"), q.projectId()));
        if (q.status() != null && !q.status().isBlank()) {
            var status = parse(q.status(), PurchaseStatus::from);
            specs.add((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        if (q.contractType() != null && !q.contractType().isBlank()) {
            var type = parse(q.contractType(), ContractType::from);
            specs.add((root, query, cb) -> cb.equal(root.get("contractType"), type));
        }
        if (q.deptId() != null) specs.add((root, query, cb) -> cb.equal(root.get("deptId"), q.deptId()));
        if (q.ownerId() != null) specs.add((root, query, cb) -> cb.equal(root.get("ownerId"), q.ownerId()));
        if (q.from() != null) specs.add((root, query, cb) -> cb.greaterThanOrEqualTo(root.get("endDate"), q.from()));
        if (q.to() != null) specs.add((root, query, cb) -> cb.lessThanOrEqualTo(root.get("startDate"), q.to()));
        if (q.aiWhere() != null && !q.aiWhere().isBlank()) {
            var ids = aiConditions.ids("purchase_orders", q.aiWhere());
            specs.add((root, query, cb) ->
                    ids.isEmpty() ? cb.disjunction() : root.get("id").in(ids));
        }
        return Specification.allOf(specs);
    }

    private static <E> E parse(String value, Function<String, E> from) {
        try {
            return from.apply(value);
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("error.badRequest");
        }
    }
}
