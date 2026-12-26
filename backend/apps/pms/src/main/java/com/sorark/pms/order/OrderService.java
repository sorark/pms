package com.sorark.pms.order;

import com.sorark.pms.ai.AiConditionFilter;
import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.invoice.InvoiceRepository;
import com.sorark.pms.order.OrderDtos.CodeName;
import com.sorark.pms.order.OrderDtos.OrderApproval;
import com.sorark.pms.order.OrderDtos.OrderLineRequest;
import com.sorark.pms.order.OrderDtos.OrderLineResponse;
import com.sorark.pms.order.OrderDtos.OrderPayload;
import com.sorark.pms.order.OrderDtos.OrderQuery;
import com.sorark.pms.order.OrderDtos.OrderRequest;
import com.sorark.pms.order.OrderDtos.OrderResponse;
import com.sorark.pms.partner.Partner;
import com.sorark.pms.partner.PartnerRepository;
import com.sorark.pms.project.ProjectRepository;
import com.sorark.pms.project.ProjectService;
import com.sorark.pms.project.ProjectType;
import com.sorark.pms.purchase.PurchaseOrderRepository;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalRef;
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
 * 受注。番号は業務日付の年ごとの連番、金額（税抜）は明細の単価 × 数量を通貨の小数位で切り捨てて合計する。
 *
 * <p>見込みで登録し、承認（order:approve、受注の部署の承認者）されると受注になる。受注・完了の受注で承認の対象の内容（顧客・契約形態・期間・通貨・金額・明細）を
 * 変えると見込みに戻り、承認し直す。承認中は変更・削除できない。
 *
 * <p>参照先（顧客・部署・社員・ファイル）の存在と顧客区分は、新しく指定した値だけ検査する（後から取引停止・退職になっても他の項目は保存できるように）。
 */
@Service
@Transactional(readOnly = true)
public class OrderService {

    /** 允许排序的字段白名单 */
    private static final Set<String> SORTABLE =
            Set.of("number", "orderDate", "startDate", "endDate", "amount", "createdAt", "updatedAt");

    /** 受注日が必須の状態 */
    private static final Set<OrderStatus> ORDERED = Set.of(OrderStatus.ORDERED, OrderStatus.COMPLETED);

    /** 明細金額の端数処理（業務規則：切り捨て） */
    private static final RoundingMode LINE_ROUNDING = RoundingMode.DOWN;

    /** numeric(15,2) の上限 */
    private static final BigDecimal MAX_AMOUNT = new BigDecimal("10000000000000");

    private final SalesOrderRepository repository;
    private final InvoiceRepository invoices;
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
    private final PurchaseOrderRepository purchases;
    private final ProjectService projects;
    private final ProjectRepository projectRepository;
    /** ApprovalService は承認申請の handler（→ OrderService）を持つので、循環しないよう遅延取得する */
    private final ApprovalService approvals;

    public OrderService(
            SalesOrderRepository repository,
            InvoiceRepository invoices,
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
            PurchaseOrderRepository purchases,
            ProjectService projects,
            ProjectRepository projectRepository,
            @Lazy ApprovalService approvals) {
        this.repository = repository;
        this.invoices = invoices;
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
        this.purchases = purchases;
        this.projects = projects;
        this.projectRepository = projectRepository;
        this.approvals = approvals;
    }

    public PageResult<OrderResponse> list(OrderQuery q) {
        var sort = q.sort() == null || q.sort().isBlank() ? "number.desc" : q.sort();
        var page = repository.findAll(spec(q), Pageables.of(q.page(), q.pageSize(), sort, SORTABLE));
        var toResponse = responses(page.getContent());
        return PageResult.of(page, toResponse::apply);
    }

    public OrderResponse get(UUID id) {
        var order = find(id);
        return responses(List.of(order)).apply(order);
    }

    @Transactional
    public OrderResponse create(OrderRequest request) {
        // 受注・完了にするのは承認（見込み → 申請 → 承認）
        if (ORDERED.contains(request.status()))
            throw ApiException.badRequest("error.orderNeedsApproval").withField("status");
        return save(request);
    }

    /** 承認を経ずに登録する（演示数据・テスト用：受注・完了の受注も直接登録できる） */
    @Transactional
    public OrderResponse createDirectly(OrderRequest request) {
        return save(request);
    }

    private OrderResponse save(OrderRequest request) {
        var r = request.normalized();
        var currency = currencies.resolve(r.currency());
        validate(r, null);
        var lines = lines(r, currency, List.of());
        var order = repository.save(new SalesOrder(
                nextNumber((r.orderDate() != null ? r.orderDate() : r.startDate()).getYear()),
                header(r, currency, lines),
                lines,
                r.files()));
        repository.flush();
        return responses(List.of(order)).apply(order);
    }

    @Transactional
    public OrderResponse update(UUID id, OrderRequest request) {
        var r = request.normalized();
        var order = find(id);
        OptimisticLock.check(r.version(), order.getVersion());
        var approval = activeApproval(id);
        if (approval != null && approval.status() == ApprovalStatus.PENDING)
            throw ApiException.conflict("error.orderInApproval");
        var currency = currencies.resolve(r.currency());
        validate(r, order);
        var lines = lines(r, currency, order.getLines());
        var next = header(r, currency, lines);
        if (!ORDERED.contains(order.getStatus())) {
            // 見込み・失注・取消から受注・完了にするのは承認
            if (ORDERED.contains(r.status()))
                throw ApiException.badRequest("error.orderNeedsApproval").withField("status");
        } else if (ORDERED.contains(r.status())
                && (!next.essential().equals(order.header().essential())
                        || !content(lines).equals(content(order.getLines())))) {
            // 受注後に承認の対象の内容を変えたら見込みに戻す
            next = withStatus(next, OrderStatus.PROSPECT);
        }
        var projectChanged = !r.projectId().equals(order.getProjectId());
        order.update(next, lines, r.files());
        // 発注のプロジェクトは受注のプロジェクトに合わせる
        if (projectChanged) purchases.findAllBySalesOrderIdOrderByNumber(id).forEach(p -> p.moveProject(r.projectId()));
        repository.flush(); // 让返回的 version 是更新后的值
        return responses(List.of(order)).apply(order);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var order = find(id);
        OptimisticLock.check(version, order.getVersion());
        // 進行中の承認申請があれば、取下げてから削除する
        if (activeApproval(id) != null) throw ApiException.conflict("error.orderInApproval");
        if (invoices.existsByOrderId(id)) throw ApiException.conflict("error.orderHasInvoices");
        if (purchases.existsBySalesOrderId(id)) throw ApiException.conflict("error.orderHasPurchases");
        // 経費精算の明細から関連付けられている受注は削除しない（月度粗利の原価に入るため）
        var hasExpenses = jdbc.sql("""
                        select exists(select 1 from expense_cost_line l join expense_claim c on c.id = l.claim_id
                                      where l.order_id = :id and c.deleted_at is null)""").param("id", id).query(Boolean.class).single();
        if (hasExpenses) throw ApiException.conflict("error.orderHasExpenses");
        repository.delete(order);
    }

    /** 明細の内容（明細 ID は含まない） */
    private static List<SalesOrderLine> content(List<SalesOrderLine> lines) {
        return lines.stream()
                .map(l -> new SalesOrderLine(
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
                        l.note()))
                .toList();
    }

    private static SalesOrder.Header withStatus(SalesOrder.Header h, OrderStatus status) {
        return new SalesOrder.Header(
                h.projectId(),
                h.partnerId(),
                h.title(),
                h.contractType(),
                status,
                h.orderDate(),
                h.startDate(),
                h.endDate(),
                h.deptId(),
                h.ownerId(),
                h.customerOrderNo(),
                h.currency(),
                h.amount(),
                h.note());
    }

    // ---------------------------------------------------------------- 承認

    /** 承認申請（受注にするのは order:approve を持つ人の承認） */
    @Transactional
    public ApprovalResponse submit(UUID id, long version) {
        find(id);
        return approvals.submit(SalesOrderApproval.TYPE, new OrderPayload(id, version));
    }

    /** 差し戻し後の再申請：修正後の最新の受注で申請し直す */
    @Transactional
    public ApprovalResponse resubmit(UUID approvalId, long version) {
        var current = approvals.payload(approvalId, OrderPayload.class);
        var order = find(current.orderId());
        return approvals.resubmit(approvalId, version, new OrderPayload(order.getId(), order.getVersion()));
    }

    /** 申請・再申請時の検査：申請時の版本号で、見込みであること */
    void checkSubmittable(OrderPayload p) {
        var order = find(p.orderId());
        OptimisticLock.check(p.orderVersion(), order.getVersion());
        if (order.getStatus() != OrderStatus.PROSPECT) throw ApiException.conflict("error.orderNotProspect");
    }

    /** 承認者を決める部署：受注の部署 */
    UUID approvalDept(OrderPayload p) {
        return find(p.orderId()).getDeptId();
    }

    /** 申請一覧の概要：受注番号 顧客 件名 */
    String summary(OrderPayload p) {
        var order = find(p.orderId());
        var partner =
                partners.findById(order.getPartnerId()).map(Partner::getName).orElse("");
        return order.getNumber() + " " + partner + " " + order.getTitle();
    }

    /** 承認されたとき：申請後に受注が変更・削除されていたら受注にしない。受注日が空なら承認日 */
    void approved(OrderPayload p) {
        var order = repository
                .findById(p.orderId())
                .orElseThrow(() -> ApiException.conflict("error.approvalTargetChanged"));
        if (order.getVersion() != p.orderVersion() || order.getStatus() != OrderStatus.PROSPECT)
            throw ApiException.conflict("error.approvalTargetChanged");
        order.approve(LocalDate.now(clock.withZone(system.zone())));
        repository.flush();
    }

    private OrderApproval activeApproval(UUID id) {
        var key = SalesOrderApproval.subjectKey(id);
        var ref = approvals.active(SalesOrderApproval.TYPE, List.of(key)).get(key);
        return ref == null ? null : new OrderApproval(ref.id(), ref.status());
    }

    // ---------------------------------------------------------------- 検査・計算

    /** 业务规则检查（各错误显示在对应输入项下）。current 为空表示新建 */
    private void validate(OrderRequest r, SalesOrder current) {
        if (current == null || !r.partnerId().equals(current.getPartnerId())) {
            var partner = partners.findById(r.partnerId())
                    .orElseThrow(() ->
                            ApiException.badRequest("error.partnerNotFound").withField("partnerId"));
            if (!partner.isCustomer())
                throw ApiException.badRequest("error.partnerNotCustomer").withField("partnerId");
        }
        if ((current == null || !r.deptId().equals(current.getDeptId())) && !depts.existsById(r.deptId()))
            throw ApiException.badRequest("error.deptNotFound").withField("deptId");
        if ((current == null || !r.ownerId().equals(current.getOwnerId())) && !employees.existsById(r.ownerId()))
            throw ApiException.badRequest("error.employeeNotFound").withField("ownerId");
        // プロジェクト：社内プロジェクトには受注を登録できない、顧客はプロジェクトの顧客と同じ（プロジェクトか顧客を変えたときだけ）
        if (current == null
                || !r.projectId().equals(current.getProjectId())
                || !r.partnerId().equals(current.getPartnerId())) {
            var project = projects.require(r.projectId(), "projectId");
            if (project.getType() == ProjectType.INTERNAL)
                throw ApiException.badRequest("error.orderProjectInternal").withField("projectId");
            if (!r.partnerId().equals(project.getPartnerId()))
                throw ApiException.badRequest("error.orderProjectPartner").withField("partnerId");
        }
        if (r.endDate().isBefore(r.startDate()))
            throw ApiException.badRequest("error.orderEndBeforeStart").withField("endDate");
        if (ORDERED.contains(r.status()) && r.orderDate() == null)
            throw ApiException.badRequest("error.orderDateRequired").withField("orderDate");

        // 新しく指定した担当要員だけ存在を確認する
        var known = current == null
                ? Set.<UUID>of()
                : current.getLines().stream()
                        .map(SalesOrderLine::employeeId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet());
        var requested = r.lines().stream()
                .map(OrderLineRequest::employeeId)
                .filter(e -> e != null && !known.contains(e))
                .collect(Collectors.toSet());
        var existing = requested.isEmpty()
                ? Set.<UUID>of()
                : employees.findAllById(requested).stream().map(e -> e.getId()).collect(Collectors.toSet());
        for (int i = 0; i < r.lines().size(); i++) {
            var line = r.lines().get(i);
            if (requested.contains(line.employeeId()) && !existing.contains(line.employeeId()))
                throw ApiException.badRequest("error.employeeNotFound").withField(field(i, "employeeId"));
            validateLine(r, line, i);
        }

        // 添付：新しく追加したファイルが存在し、参照できること
        var knownFiles = current == null ? Set.<UUID>of() : Set.copyOf(current.getFileIds());
        var added = r.files().stream().filter(f -> !knownFiles.contains(f)).toList();
        if (!added.isEmpty()
                && files.list(added, SecurityContextHolder.getContext().getAuthentication())
                                .size()
                        != added.size())
            throw ApiException.badRequest("error.fileNotFound").withField("files");
    }

    private void validateLine(OrderRequest r, OrderLineRequest line, int i) {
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
    private List<SalesOrderLine> lines(OrderRequest r, Currency currency, List<SalesOrderLine> current) {
        var ids = current.stream().map(SalesOrderLine::lineId).collect(Collectors.toSet());
        var used = new HashSet<UUID>();
        var result = new ArrayList<SalesOrderLine>();
        for (int i = 0; i < r.lines().size(); i++) {
            var l = r.lines().get(i);
            requireScale(l.unitPrice(), currency, field(i, "unitPrice"));
            requireScale(l.excessRate(), currency, field(i, "excessRate"));
            requireScale(l.deductionRate(), currency, field(i, "deductionRate"));
            var amount = Money.round(l.unitPrice().multiply(l.quantity()), currency, LINE_ROUNDING);
            if (amount.compareTo(MAX_AMOUNT) >= 0)
                throw ApiException.badRequest("validation.amount").withField(field(i, "quantity"));
            var id = l.id() != null && ids.contains(l.id()) && used.add(l.id()) ? l.id() : UUID.randomUUID();
            result.add(new SalesOrderLine(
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
                    l.note()));
        }
        return result;
    }

    private static SalesOrder.Header header(OrderRequest r, Currency currency, List<SalesOrderLine> lines) {
        var total = lines.stream().map(SalesOrderLine::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
        // 合計が上限を超える場合は明細全体のエラー
        if (total.compareTo(MAX_AMOUNT) >= 0)
            throw ApiException.badRequest("error.orderAmountTooLarge").withField("lines");
        return new SalesOrder.Header(
                r.projectId(),
                r.partnerId(),
                r.title(),
                r.contractType(),
                r.status(),
                r.orderDate(),
                r.startDate(),
                r.endDate(),
                r.deptId(),
                r.ownerId(),
                r.customerOrderNo(),
                currency,
                total,
                r.note());
    }

    /** 小数位が通貨の桁数を超えるとき、その項目のエラー（Money.requireScale と同じ文言） */
    private static void requireScale(BigDecimal amount, Currency currency, String field) {
        if (amount != null && amount.stripTrailingZeros().scale() > Money.digits(currency))
            throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            Money.SCALE_ERROR,
                            currency.getCurrencyCode(),
                            Money.digits(currency))
                    .withField(field);
    }

    /** Bean Validation と同じ形式の字段名：lines[1].unitPrice */
    private static String field(int i, String name) {
        return "lines[" + i + "]." + name;
    }

    /** J2026-0001 形式：登録日（業務時区）の年ごとの連番（同時登録でも重複しない） */
    /** 番号の年は業務日付（@param year）の年。登録した日の年ではない */
    private String nextNumber(int year) {
        var no = jdbc.sql("""
                        insert into sales_order_number (year, last_no) values (:year, 1)
                        on conflict (year) do update set last_no = sales_order_number.last_no + 1
                        returning last_no""").param("year", year).query(Integer.class).single();
        return "J%d-%04d".formatted(year, no);
    }

    // ---------------------------------------------------------------- 响应

    /** 参照先（顧客・部署・社員・ファイル・更新者）を一次查询して响应を組み立てる */
    private Function<SalesOrder, OrderResponse> responses(Collection<SalesOrder> orders) {
        var projectMap = codeNames(
                projectRepository.findAllById(ids(orders, o -> List.of(o.getProjectId()))),
                p -> p.getId(),
                p -> new CodeName(p.getNumber(), p.getName()));
        var partnerMap = codeNames(
                partners.findAllById(ids(orders, o -> List.of(o.getPartnerId()))),
                Partner::getId,
                p -> new CodeName(p.getCode(), p.getName()));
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
                employees.findAllById(employeeIds), e -> e.getId(), e -> new CodeName(e.getCode(), e.getName()));
        var fileIds = ids(orders, SalesOrder::getFileIds);
        var fileMap = fileIds.isEmpty()
                ? Map.<UUID, FileResponse>of()
                : files
                        .list(
                                List.copyOf(fileIds),
                                SecurityContextHolder.getContext().getAuthentication())
                        .stream()
                        .collect(Collectors.toMap(FileResponse::id, f -> f));
        var names = userNames.of(orders);
        var approvalMap = orders.isEmpty()
                ? Map.<String, ApprovalRef>of()
                : approvals.active(
                        SalesOrderApproval.TYPE,
                        orders.stream()
                                .map(o -> SalesOrderApproval.subjectKey(o.getId()))
                                .toList());
        return o -> {
            var approval = approvalMap.get(SalesOrderApproval.subjectKey(o.getId()));
            var currency = o.getCurrency();
            var lines = o.getLines().stream()
                    .map(l -> new OrderLineResponse(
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
                            l.note()))
                    .toList();
            return new OrderResponse(
                    o.getId(),
                    o.getNumber(),
                    o.getProjectId(),
                    projectMap.get(o.getProjectId()),
                    o.getPartnerId(),
                    partnerMap.get(o.getPartnerId()),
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
                    o.getCustomerOrderNo(),
                    currency,
                    Money.scaled(o.getAmount(), currency),
                    lines,
                    o.getFileIds().stream()
                            .map(fileMap::get)
                            .filter(Objects::nonNull)
                            .toList(),
                    o.getNote(),
                    approval == null ? null : new OrderApproval(approval.id(), approval.status()),
                    o.getVersion(),
                    o.getCreatedAt(),
                    names.name(o.getCreatedBy()),
                    o.getUpdatedAt(),
                    names.name(o.getUpdatedBy()));
        };
    }

    /** 数量・時間は末尾の 0 を付けない（1.00 → 1、160.0 → 160、0.50 → 0.5） */
    private static BigDecimal plain(BigDecimal v) {
        if (v == null) return null;
        var s = v.stripTrailingZeros();
        return s.scale() < 0 ? s.setScale(0, RoundingMode.UNNECESSARY) : s;
    }

    private static Set<UUID> ids(Collection<SalesOrder> orders, Function<SalesOrder, Collection<UUID>> f) {
        return orders.stream()
                .flatMap(o -> f.apply(o).stream())
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
    }

    /** ID → 表示（已删除的不含）。参照先がないときは null になるので Map.of は使わない */
    private static <T> Map<UUID, CodeName> codeNames(
            List<T> list, Function<T, UUID> id, Function<T, CodeName> codeName) {
        var result = new HashMap<UUID, CodeName>();
        list.forEach(t -> result.put(id.apply(t), codeName.apply(t)));
        return result;
    }

    private SalesOrder find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.orderNotFound"));
    }

    private Specification<SalesOrder> spec(OrderQuery q) {
        var specs = new ArrayList<Specification<SalesOrder>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) -> {
                // 顧客（コード・名称・カナ・略称）でも探せる
                var sub = query.subquery(UUID.class);
                var p = sub.from(Partner.class);
                sub.select(p.get("id"))
                        .where(cb.or(
                                cb.like(cb.lower(p.get("code")), like),
                                cb.like(cb.lower(p.get("name")), like),
                                cb.like(cb.lower(p.get("nameKana")), like),
                                cb.like(cb.lower(p.get("shortName")), like)));
                // 営業担当（社員のコード・氏名・カナ）でも探せる：担当者は远程搜索的下拉框，AI 筛选只能通过关键字指定
                var owners = query.subquery(UUID.class);
                var e = owners.from(Employee.class);
                owners.select(e.get("id"))
                        .where(cb.or(
                                cb.like(cb.lower(e.get("code")), like),
                                cb.like(cb.lower(e.get("name")), like),
                                cb.like(cb.lower(e.get("nameKana")), like)));
                return cb.or(
                        cb.like(cb.lower(root.get("number")), like),
                        cb.like(cb.lower(root.get("title")), like),
                        cb.like(cb.lower(root.get("customerOrderNo")), like),
                        root.get("partnerId").in(sub),
                        root.get("ownerId").in(owners));
            });
        }
        if (q.projectId() != null) specs.add((root, query, cb) -> cb.equal(root.get("projectId"), q.projectId()));
        if (q.partnerId() != null) specs.add((root, query, cb) -> cb.equal(root.get("partnerId"), q.partnerId()));
        if (q.status() != null && !q.status().isBlank()) {
            var status = parse(q.status(), OrderStatus::from);
            specs.add((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        if (q.contractType() != null && !q.contractType().isBlank()) {
            var type = parse(q.contractType(), ContractType::from);
            specs.add((root, query, cb) -> cb.equal(root.get("contractType"), type));
        }
        if (q.deptId() != null) specs.add((root, query, cb) -> cb.equal(root.get("deptId"), q.deptId()));
        if (q.ownerId() != null) specs.add((root, query, cb) -> cb.equal(root.get("ownerId"), q.ownerId()));
        // 受注期間が指定範囲と重なる
        if (q.from() != null) specs.add((root, query, cb) -> cb.greaterThanOrEqualTo(root.get("endDate"), q.from()));
        if (q.to() != null) specs.add((root, query, cb) -> cb.lessThanOrEqualTo(root.get("startDate"), q.to()));
        if (q.aiWhere() != null && !q.aiWhere().isBlank()) {
            // AI 条件：以用户的权限只读执行，换成 ID
            var ids = aiConditions.ids("orders", q.aiWhere());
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
