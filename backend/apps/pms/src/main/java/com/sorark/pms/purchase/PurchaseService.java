package com.sorark.pms.purchase;

import com.sorark.pms.ai.AiConditionFilter;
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
import com.sorark.pms.partner.PartnerRepository;
import com.sorark.pms.purchase.PurchaseDtos.MarginLine;
import com.sorark.pms.purchase.PurchaseDtos.MarginResponse;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseLineRequest;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseLineResponse;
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
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 発注（第 1 阶段：承認なし）。番号は登録日の年ごとの連番、金額（税抜）は明細の単価 × 数量を通貨の小数位で切り捨てて合計する。
 *
 * <p>参照先（発注先・受注・部署・社員・ファイル・受注明細）は、新しく指定した値だけ検査する（後から取引停止・退職になっても他の項目は保存できるように）。
 * 粗利は受注明細との対応から計算する（受注単価 − 発注単価、受注金額 − 発注金額）。
 */
@Service
@Transactional(readOnly = true)
public class PurchaseService {

    private static final Set<String> SORTABLE =
            Set.of("number", "orderDate", "startDate", "endDate", "amount", "createdAt", "updatedAt");

    /** 発注日が必須の状態 */
    private static final Set<PurchaseStatus> ORDERED = Set.of(PurchaseStatus.ORDERED, PurchaseStatus.COMPLETED);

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
            AiConditionFilter aiConditions) {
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
        var r = request.normalized();
        var currency = currencies.resolve(r.currency());
        validate(r, currency, null);
        var lines = lines(r, currency, List.of());
        var order = repository.save(new PurchaseOrder(nextNumber(), header(r, currency, lines), lines, r.files()));
        repository.flush();
        return responses(List.of(order)).apply(order);
    }

    @Transactional
    public PurchaseResponse update(UUID id, PurchaseRequest request) {
        var r = request.normalized();
        var order = find(id);
        OptimisticLock.check(r.version(), order.getVersion());
        var currency = currencies.resolve(r.currency());
        validate(r, currency, order);
        var lines = lines(r, currency, order.getLines());
        order.update(header(r, currency, lines), lines, r.files());
        repository.flush(); // 让返回的 version 是更新后的值
        return responses(List.of(order)).apply(order);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var order = find(id);
        OptimisticLock.check(version, order.getVersion());
        repository.delete(order);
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

    /** 业务规则检查（各错误显示在对应输入项下）。current 为空表示新建 */
    private void validate(PurchaseRequest r, Currency currency, PurchaseOrder current) {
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
        if (ORDERED.contains(r.status()) && r.orderDate() == null)
            throw ApiException.badRequest("error.purchaseDateRequired").withField("orderDate");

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

    private static PurchaseOrder.Header header(PurchaseRequest r, Currency currency, List<PurchaseOrderLine> lines) {
        var total = lines.stream().map(PurchaseOrderLine::amount).reduce(BigDecimal.ZERO, BigDecimal::add);
        if (total.compareTo(MAX_AMOUNT) >= 0)
            throw ApiException.badRequest("error.orderAmountTooLarge").withField("lines");
        return new PurchaseOrder.Header(
                r.partnerId(),
                r.salesOrderId(),
                r.title(),
                r.contractType(),
                r.status(),
                r.orderDate(),
                r.startDate(),
                r.endDate(),
                r.deptId(),
                r.ownerId(),
                currency,
                total,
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
    private String nextNumber() {
        var year = LocalDate.now(clock.withZone(system.zone())).getYear();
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
            return new PurchaseResponse(
                    o.getId(),
                    o.getNumber(),
                    o.getPartnerId(),
                    partnerMap.get(o.getPartnerId()),
                    o.getSalesOrderId(),
                    o.getSalesOrderId() == null ? null : salesMap.get(o.getSalesOrderId()),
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
                    o.getNote(),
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
