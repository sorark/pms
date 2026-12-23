package com.sorark.pms.bill;

import com.sorark.pms.bill.SupplierBillDtos.BillPayment;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillCandidate;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillGenerateRequest;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillLineRequest;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillLineResponse;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillQuery;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillReopenRequest;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillRequest;
import com.sorark.pms.bill.SupplierBillDtos.SupplierBillResponse;
import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.invoice.InvoiceDtos.TaxSummary;
import com.sorark.pms.invoice.PaymentStatus;
import com.sorark.pms.invoice.TaxCategory;
import com.sorark.pms.order.OrderDtos.CodeName;
import com.sorark.pms.order.OrderUnit;
import com.sorark.pms.order.Settlement;
import com.sorark.pms.partner.Partner;
import com.sorark.pms.partner.PartnerRepository;
import com.sorark.pms.payment.PaymentMethod;
import com.sorark.pms.purchase.PurchaseOrder;
import com.sorark.pms.purchase.PurchaseOrderLine;
import com.sorark.pms.purchase.PurchaseOrderRepository;
import com.sorark.pms.purchase.PurchaseStatus;
import com.sorark.pms.worktime.WorkActuals;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.file.FileDtos.FileResponse;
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
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 仕入（協力会社から受け取った請求書の計上）。
 *
 * <p>業務規則：
 *
 * <ul>
 *   <li>発注済み・完了の発注の、発注期間に重なる対象月に一件。番号（B2026-0001）は登録時に採番
 *   <li>明細金額 = 単価 × 数量、精算額 =（稼働時間 − 上限）× 超過単価 または −（下限 − 稼働時間）× 控除単価。いずれも切り捨て（請求書と同じ）
 *   <li>消費税は税区分ごとに税抜額を合計してから一回だけ計算し、端数処理は先方の請求書に合わせて選ぶ（既定は切り捨て）
 *   <li>下書きは事業部（purchase:edit）が編集・削除し、経理（payable:edit）が確定すると買掛金。確定後の誤りは経理が下書きに戻す
 * </ul>
 */
@Service
@Transactional(readOnly = true)
public class SupplierBillService {

    private static final Set<String> SORTABLE =
            Set.of("number", "billingMonth", "billDate", "dueDate", "total", "createdAt", "updatedAt");

    /** 仕入を登録できる発注の状態 */
    private static final Set<PurchaseStatus> BILLABLE = Set.of(PurchaseStatus.ORDERED, PurchaseStatus.COMPLETED);

    /** 通知：確定した仕入を下書きに戻した */
    static final String REOPENED = "supplierBill.reopened";

    /** 金額・精算額の端数処理（業務規則：切り捨て） */
    private static final RoundingMode ROUNDING = RoundingMode.DOWN;

    /** numeric(15,2) の上限 */
    private static final BigDecimal MAX_AMOUNT = new BigDecimal("10000000000000");

    private final SupplierBillRepository repository;
    private final PurchaseOrderRepository purchases;
    private final PartnerRepository partners;
    private final DeptRepository depts;
    private final EmployeeRepository employees;
    private final FileService files;
    private final UserNames userNames;
    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final Clock clock;
    private final NotificationService notifications;
    private final WorkActuals workActuals;

    public SupplierBillService(
            SupplierBillRepository repository,
            PurchaseOrderRepository purchases,
            PartnerRepository partners,
            DeptRepository depts,
            EmployeeRepository employees,
            FileService files,
            UserNames userNames,
            JdbcClient jdbc,
            RakuSystemProperties system,
            Clock clock,
            NotificationService notifications,
            WorkActuals workActuals) {
        this.repository = repository;
        this.purchases = purchases;
        this.partners = partners;
        this.depts = depts;
        this.employees = employees;
        this.files = files;
        this.userNames = userNames;
        this.jdbc = jdbc;
        this.system = system;
        this.clock = clock;
        this.notifications = notifications;
        this.workActuals = workActuals;
    }

    public PageResult<SupplierBillResponse> list(SupplierBillQuery q) {
        var sort = q.sort() == null || q.sort().isBlank() ? "billingMonth.desc" : q.sort();
        var page = repository.findAll(spec(q), Pageables.of(q.page(), q.pageSize(), sort, SORTABLE));
        var toResponse = responses(page.getContent());
        return PageResult.of(page, toResponse::apply);
    }

    public SupplierBillResponse get(UUID id) {
        var bill = find(id);
        return responses(List.of(bill)).apply(bill);
    }

    @Transactional
    public SupplierBillResponse create(SupplierBillRequest request) {
        var r = request.normalized();
        var order = billableOrder(r.purchaseOrderId(), "purchaseOrderId");
        var month = billingMonth(order, r.billingMonth());
        var lines = lines(r.lines(), order, List.of());
        var bill = new SupplierBill(
                nextNumber(month.getYear()),
                order.getId(),
                order.getPartnerId(),
                month,
                order.getCurrency(),
                header(r, order, month, lines),
                lines,
                checkedFiles(r.files(), List.of()));
        bill = repository.save(bill);
        repository.flush();
        return responses(List.of(bill)).apply(bill);
    }

    @Transactional
    public SupplierBillResponse update(UUID id, SupplierBillRequest request) {
        var r = request.normalized();
        var bill = find(id);
        OptimisticLock.check(r.version(), bill.getVersion());
        requireDraft(bill);
        // 発注・対象月は変えられない（別の発注・月は新しく登録する）
        if (!r.purchaseOrderId().equals(bill.getPurchaseOrderId()))
            throw ApiException.badRequest("error.supplierBillFixed").withField("purchaseOrderId");
        if (!month(r.billingMonth()).atDay(1).equals(bill.getBillingMonth()))
            throw ApiException.badRequest("error.supplierBillFixed").withField("billingMonth");
        var order = purchases
                .findById(bill.getPurchaseOrderId())
                .orElseThrow(() -> ApiException.badRequest("error.purchaseNotFound"));
        var lines = lines(r.lines(), order, bill.getLines());
        bill.update(header(r, order, bill.getBillingMonth(), lines), lines, checkedFiles(r.files(), bill.getFileIds()));
        repository.flush();
        return responses(List.of(bill)).apply(bill);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var bill = find(id);
        OptimisticLock.check(version, bill.getVersion());
        requireDraft(bill);
        repository.delete(bill);
    }

    /**
     * 発注から作成：対象月に仕入れる発注明細（{@link #billable}）を引き継いだ下書き。人月は数量 1、時間は数量 0（実績を入力）、一式は発注の数量。
     * 請求日は対象月の末日
     */
    @Transactional
    public SupplierBillResponse generate(SupplierBillGenerateRequest request) {
        var order = billableOrder(request.purchaseOrderId(), "purchaseOrderId");
        var month = billingMonth(order, request.month());
        var ym = YearMonth.from(month);
        // 承認済みの作業時間があれば、時間の明細の数量と上下割の稼働時間に入れる（後から変更できる）
        var approved = workActuals.approved(
                List.of(month),
                order.getLines().stream().map(PurchaseOrderLine::salesLineId).toList());
        var requests = order.getLines().stream()
                .filter(l -> billable(order, l, ym))
                .map(l -> {
                    var hours = WorkActuals.hours(approved, ym, l.salesLineId(), l.employeeId());
                    return new SupplierBillLineRequest(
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
                            null);
                })
                .toList();
        if (requests.isEmpty())
            throw ApiException.badRequest("error.supplierBillNoLines").withField("month");
        var lines = lines(requests, order, List.of());
        var r = new SupplierBillRequest(
                order.getId(),
                ym.toString(),
                ym.atEndOfMonth(),
                null,
                null,
                TaxRounding.DOWN,
                requests,
                List.of(),
                null,
                null);
        var bill = repository.save(new SupplierBill(
                nextNumber(month.getYear()),
                order.getId(),
                order.getPartnerId(),
                month,
                order.getCurrency(),
                header(r, order, month, lines),
                lines,
                List.of()));
        repository.flush();
        return responses(List.of(bill)).apply(bill);
    }

    /** 仕入登録の候補：対象月に仕入れる明細がある発注済み・完了の発注のうち、その月の仕入がまだないもの（番号順） */
    public List<SupplierBillCandidate> candidates(String month) {
        var ym = month(month);
        var start = ym.atDay(1);
        var end = ym.atEndOfMonth();
        Specification<PurchaseOrder> spec = (root, query, cb) -> cb.and(
                root.get("status").in(BILLABLE),
                cb.lessThanOrEqualTo(root.get("startDate"), end),
                cb.greaterThanOrEqualTo(root.get("endDate"), start));
        var list = purchases.findAll(spec, Sort.by("number"));
        if (list.isEmpty()) return List.of();
        var billed = new HashSet<>(jdbc.sql("""
                        select purchase_order_id from supplier_bill
                        where billing_month = :month and purchase_order_id in (:ids) and deleted_at is null""")
                .param("month", start)
                .param("ids", list.stream().map(PurchaseOrder::getId).toList())
                .query(UUID.class)
                .list());
        var open = list.stream()
                .filter(o -> !billed.contains(o.getId()))
                .filter(o -> o.getLines().stream().anyMatch(l -> billable(o, l, ym)))
                .toList();
        var partnerMap = codeNames(
                partners.findAllById(ids(open, o -> List.of(o.getPartnerId()))),
                Partner::getId,
                p -> new CodeName(p.getCode(), p.getName()));
        var deptMap = codeNames(
                depts.findAllById(ids(open, o -> List.of(o.getDeptId()))),
                d -> d.getId(),
                d -> new CodeName(d.getCode(), d.getName()));
        var ownerMap = codeNames(
                employees.findAllById(ids(open, o -> List.of(o.getOwnerId()))),
                Employee::getId,
                e -> new CodeName(e.getCode(), e.getName()));
        return open.stream()
                .map(o -> new SupplierBillCandidate(
                        o.getId(),
                        o.getNumber(),
                        o.getTitle(),
                        partnerMap.get(o.getPartnerId()),
                        deptMap.get(o.getDeptId()),
                        ownerMap.get(o.getOwnerId()),
                        o.getCurrency(),
                        Money.scaled(o.getAmount(), o.getCurrency())))
                .toList();
    }

    // ---------------------------------------------------------------- 確定・下書きに戻す

    /** 確定（買掛金に計上）：数量 0 の明細・稼働時間未入力の精算明細があれば確定できない */
    @Transactional
    public SupplierBillResponse confirm(UUID id, long version) {
        var bill = find(id);
        OptimisticLock.check(version, bill.getVersion());
        requireDraft(bill);
        var lines = bill.getLines();
        for (int i = 0; i < lines.size(); i++) {
            var line = lines.get(i);
            if (line.quantity().signum() == 0)
                throw new ApiException(HttpStatus.BAD_REQUEST, "error.supplierBillQuantityZero", i + 1);
            if (line.hasSettlement() && line.workHours() == null)
                throw new ApiException(HttpStatus.BAD_REQUEST, "error.supplierBillHoursRequired", i + 1);
        }
        bill.confirm(clock.instant(), currentUserId());
        repository.flush();
        return responses(List.of(bill)).apply(bill);
    }

    /** 確定した仕入を下書きに戻す（理由を登録した人に通知する） */
    @Transactional
    public SupplierBillResponse reopen(UUID id, SupplierBillReopenRequest request) {
        var bill = find(id);
        OptimisticLock.check(request.version(), bill.getVersion());
        if (bill.getStatus() != SupplierBillStatus.CONFIRMED)
            throw ApiException.conflict("error.supplierBillNotConfirmed");
        // 支払を登録した仕入は戻せない（支払を削除してから）
        if (bill.getPaidAmount().signum() > 0) throw ApiException.conflict("error.supplierBillPaid");
        bill.reopen();
        repository.flush();
        var actor = currentUserId();
        var creator = bill.getCreatedBy();
        if (creator != null && !creator.equals(actor))
            notifications.notify(
                    List.of(creator),
                    Notification.of(
                                    REOPENED,
                                    bill.getNumber(),
                                    YearMonth.from(bill.getBillingMonth()),
                                    request.reason().trim())
                            .link("/supplier-bills/" + bill.getId()));
        return responses(List.of(bill)).apply(bill);
    }

    // ---------------------------------------------------------------- 検査・計算

    /** 仕入を登録できる発注（発注済み・完了） */
    private PurchaseOrder billableOrder(UUID id, String field) {
        var order = purchases
                .findById(id)
                .orElseThrow(
                        () -> ApiException.badRequest("error.purchaseNotFound").withField(field));
        if (!BILLABLE.contains(order.getStatus()))
            throw ApiException.badRequest("error.supplierBillOrderStatus").withField(field);
        return order;
    }

    /** 対象月：発注期間に重なり、同じ発注の同じ月の仕入がまだないこと */
    private LocalDate billingMonth(PurchaseOrder order, String value) {
        var ym = month(value);
        if (ym.atDay(1).isAfter(order.getEndDate()) || ym.atEndOfMonth().isBefore(order.getStartDate()))
            throw ApiException.badRequest("error.supplierBillMonthOutside").withField("billingMonth");
        if (repository.existsByPurchaseOrderIdAndBillingMonth(order.getId(), ym.atDay(1)))
            throw new ApiException(HttpStatus.CONFLICT, "error.supplierBillExists", ym.toString())
                    .withField("billingMonth");
        return ym.atDay(1);
    }

    /** 対象月に仕入れる発注明細：人月・時間は明細期間（空は発注期間）が対象月に重なるもの、一式は期間の終わり（納品）が対象月のもの */
    private static boolean billable(PurchaseOrder order, PurchaseOrderLine line, YearMonth month) {
        var start = line.startDate() != null ? line.startDate() : order.getStartDate();
        var end = line.endDate() != null ? line.endDate() : order.getEndDate();
        if (line.unit() == OrderUnit.LOT) return YearMonth.from(end).equals(month);
        return !start.isAfter(month.atEndOfMonth()) && !end.isBefore(month.atDay(1));
    }

    private SupplierBill.Header header(
            SupplierBillRequest r, PurchaseOrder order, LocalDate month, List<SupplierBillLine> lines) {
        var currency = order.getCurrency();
        var taxes = taxes(lines, currency, r.taxRounding());
        var subtotal = taxes.stream().map(TaxSummary::base).reduce(BigDecimal.ZERO, BigDecimal::add);
        var tax = taxes.stream().map(TaxSummary::tax).reduce(BigDecimal.ZERO, BigDecimal::add);
        var total = subtotal.add(tax);
        if (total.abs().compareTo(MAX_AMOUNT) >= 0)
            throw ApiException.badRequest("error.invoiceAmountTooLarge").withField("lines");
        var dueDate = r.dueDate() != null ? r.dueDate() : dueDate(order, YearMonth.from(month));
        return new SupplierBill.Header(
                r.billDate(), r.supplierInvoiceNo(), dueDate, r.taxRounding(), subtotal, tax, total, r.note());
    }

    /** 明細：発注明細の検査、要員・精算条件の引き継ぎ、金額・精算額の計算、既存の明細 ID の引き継ぎ */
    private List<SupplierBillLine> lines(
            List<SupplierBillLineRequest> requests, PurchaseOrder order, List<SupplierBillLine> current) {
        var currency = order.getCurrency();
        var orderLines = order.getLines().stream().collect(Collectors.toMap(PurchaseOrderLine::lineId, l -> l));
        var ids = current.stream().map(SupplierBillLine::lineId).collect(Collectors.toSet());
        var used = new HashSet<UUID>();
        var linked = new HashSet<UUID>();
        var result = new ArrayList<SupplierBillLine>();
        for (int i = 0; i < requests.size(); i++) {
            var l = requests.get(i);
            PurchaseOrderLine source = null;
            if (l.purchaseLineId() != null) {
                source = orderLines.get(l.purchaseLineId());
                if (source == null)
                    throw ApiException.badRequest("error.supplierBillLineNotFound")
                            .withField(field(i, "purchaseLineId"));
                if (!linked.add(l.purchaseLineId()))
                    throw ApiException.badRequest("error.supplierBillLineDuplicated")
                            .withField(field(i, "purchaseLineId"));
            }
            requireScale(l.unitPrice(), currency, field(i, "unitPrice"));
            var amount = Money.round(l.unitPrice().multiply(l.quantity()), currency, ROUNDING);
            if (amount.compareTo(MAX_AMOUNT) >= 0)
                throw ApiException.badRequest("validation.amount").withField(field(i, "quantity"));

            // 精算条件は発注明細から写す（上下割のときだけ稼働時間を使う）
            var range = source != null && source.settlement() == Settlement.RANGE;
            var hours = range ? l.workHours() : null;
            var id = l.id() != null && ids.contains(l.id()) && used.add(l.id()) ? l.id() : UUID.randomUUID();
            result.add(new SupplierBillLine(
                    id,
                    l.purchaseLineId(),
                    l.item(),
                    source == null ? null : source.employeeId(),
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
    static BigDecimal settlement(BigDecimal hours, PurchaseOrderLine terms, Currency currency) {
        if (hours == null) return null;
        if (hours.compareTo(terms.upperHours()) > 0)
            return Money.round(hours.subtract(terms.upperHours()).multiply(terms.excessRate()), currency, ROUNDING);
        if (hours.compareTo(terms.lowerHours()) < 0)
            return Money.round(terms.lowerHours().subtract(hours).multiply(terms.deductionRate()), currency, ROUNDING)
                    .negate();
        return BigDecimal.ZERO;
    }

    /** 税区分ごとの税抜額と消費税（合計してから一回だけ端数処理）。明細にある税区分のみ、標準・軽減・対象外の順 */
    static List<TaxSummary> taxes(List<SupplierBillLine> lines, Currency currency, TaxRounding rounding) {
        var bases = new EnumMap<TaxCategory, BigDecimal>(TaxCategory.class);
        for (var l : lines) bases.merge(l.taxCategory(), l.netAmount(), BigDecimal::add);
        return bases.entrySet().stream()
                .map(e -> new TaxSummary(
                        e.getKey(),
                        e.getKey().rate(),
                        Money.scaled(e.getValue(), currency),
                        Money.scaled(
                                Money.round(e.getValue().multiply(e.getKey().ratio()), currency, rounding.mode()),
                                currency)))
                .toList();
    }

    /** 支払予定日：対象月から発注の支払月（空は発注先の設定、既定 翌月）後の支払日（既定 末日、月の日数を超えると末日） */
    private LocalDate dueDate(PurchaseOrder order, YearMonth month) {
        Integer months = order.getPaymentMonth();
        Integer day = order.getPaymentDay();
        if (months == null || day == null) {
            var partner = partners.findById(order.getPartnerId()).orElse(null);
            if (partner != null && partner.getPaymentMonth() != null && partner.getPaymentDay() != null) {
                months = partner.getPaymentMonth();
                day = partner.getPaymentDay();
            }
        }
        var due = month.plusMonths(months == null ? 1 : months);
        return due.atDay(Math.min(day == null ? 31 : day, due.lengthOfMonth()));
    }

    /** 新しく添付したファイルが参照できること */
    private List<UUID> checkedFiles(List<UUID> requested, List<UUID> current) {
        var added = requested.stream().filter(f -> !current.contains(f)).toList();
        if (!added.isEmpty()
                && files.list(added, SecurityContextHolder.getContext().getAuthentication())
                                .size()
                        != added.size())
            throw ApiException.badRequest("error.fileNotFound").withField("files");
        return requested;
    }

    private static void requireDraft(SupplierBill bill) {
        if (bill.getStatus() != SupplierBillStatus.DRAFT) throw ApiException.conflict("error.supplierBillNotDraft");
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

    private static YearMonth month(String value) {
        try {
            return YearMonth.parse(value);
        } catch (DateTimeParseException | NullPointerException e) {
            throw ApiException.badRequest("error.badRequest");
        }
    }

    /** B2026-0001 形式：登録日（業務時区）の年ごとの連番（同時登録でも重複しない） */
    /** 番号の年は業務日付（@param year）の年。登録した日の年ではない */
    private String nextNumber(int year) {
        var no = jdbc.sql("""
                        insert into supplier_bill_number (year, last_no) values (:year, 1)
                        on conflict (year) do update set last_no = supplier_bill_number.last_no + 1
                        returning last_no""").param("year", year).query(Integer.class).single();
        return "B%d-%04d".formatted(year, no);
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

    private static BigDecimal approvedHours(
            Map<WorkActuals.Key, BigDecimal> approved, SupplierBill bill, PurchaseOrderLine line) {
        if (line == null) return null;
        return WorkActuals.hours(
                approved, YearMonth.from(bill.getBillingMonth()), line.salesLineId(), line.employeeId());
    }

    private Function<SupplierBill, SupplierBillResponse> responses(Collection<SupplierBill> bills) {
        var orderMap = purchases.findAllById(ids(bills, b -> List.of(b.getPurchaseOrderId()))).stream()
                .collect(Collectors.toMap(PurchaseOrder::getId, o -> o));
        var partnerMap = partners.findAllById(ids(bills, b -> List.of(b.getPartnerId()))).stream()
                .collect(Collectors.toMap(Partner::getId, p -> p));
        var deptMap = codeNames(
                depts.findAllById(ids(orderMap.values(), o -> List.of(o.getDeptId()))),
                d -> d.getId(),
                d -> new CodeName(d.getCode(), d.getName()));
        var employeeIds = new HashSet<UUID>();
        orderMap.values().forEach(o -> employeeIds.add(o.getOwnerId()));
        bills.forEach(b -> b.getLines().forEach(l -> {
            if (l.employeeId() != null) employeeIds.add(l.employeeId());
        }));
        var employeeMap = codeNames(
                employees.findAllById(employeeIds), Employee::getId, e -> new CodeName(e.getCode(), e.getName()));
        var fileIds = ids(bills, SupplierBill::getFileIds);
        var fileMap = fileIds.isEmpty()
                ? Map.<UUID, FileResponse>of()
                : files
                        .list(
                                List.copyOf(fileIds),
                                SecurityContextHolder.getContext().getAuthentication())
                        .stream()
                        .collect(Collectors.toMap(FileResponse::id, f -> f));
        var paymentMap = payments(ids(bills, b -> List.of(b.getId())));
        // 承認済み作業時間：仕入明細 → 発注明細の受注明細・要員
        var purchaseLines = orderMap.values().stream()
                .flatMap(o -> o.getLines().stream())
                .collect(Collectors.toMap(PurchaseOrderLine::lineId, l -> l, (a, b) -> a));
        var approvedHours = workActuals.approved(
                bills.stream().map(SupplierBill::getBillingMonth).collect(Collectors.toSet()),
                purchaseLines.values().stream()
                        .map(PurchaseOrderLine::salesLineId)
                        .toList());
        var names = userNames.of(bills);
        var confirmedByNames = userNames.ofIds(ids(bills, b -> {
            var list = new ArrayList<UUID>();
            list.add(b.getConfirmedBy());
            return list;
        }));
        return b -> {
            var currency = b.getCurrency();
            var order = orderMap.get(b.getPurchaseOrderId());
            var partner = partnerMap.get(b.getPartnerId());
            var lines = b.getLines().stream()
                    .map(l -> new SupplierBillLineResponse(
                            l.lineId(),
                            l.purchaseLineId(),
                            l.item(),
                            l.employeeId(),
                            l.employeeId() == null ? null : employeeMap.get(l.employeeId()),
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
                            plain(approvedHours(approvedHours, b, purchaseLines.get(l.purchaseLineId())))))
                    .toList();
            return new SupplierBillResponse(
                    b.getId(),
                    b.getNumber(),
                    b.getPurchaseOrderId(),
                    order == null ? null : new CodeName(order.getNumber(), order.getTitle()),
                    b.getPartnerId(),
                    partner == null ? null : new CodeName(partner.getCode(), partner.getName()),
                    partner == null ? null : partner.getInvoiceNumber(),
                    order == null ? null : deptMap.get(order.getDeptId()),
                    order == null ? null : employeeMap.get(order.getOwnerId()),
                    YearMonth.from(b.getBillingMonth()).toString(),
                    b.getBillDate(),
                    b.getSupplierInvoiceNo(),
                    b.getDueDate(),
                    b.getStatus(),
                    currency,
                    b.getTaxRounding(),
                    Money.scaled(b.getSubtotal(), currency),
                    Money.scaled(b.getTax(), currency),
                    Money.scaled(b.getTotal(), currency),
                    taxes(b.getLines(), currency, b.getTaxRounding()),
                    Money.scaled(b.getPaidAmount(), currency),
                    Money.scaled(b.balance(), currency),
                    b.getStatus() == SupplierBillStatus.CONFIRMED
                            ? PaymentStatus.of(b.getPaidAmount(), b.getTotal())
                            : null,
                    paymentMap.getOrDefault(b.getId(), List.of()).stream()
                            .map(p -> new BillPayment(
                                    p.paymentId(),
                                    p.paymentDate(),
                                    p.method(),
                                    Money.scaled(p.amount(), currency),
                                    Money.scaled(p.fee(), currency)))
                            .toList(),
                    lines,
                    b.getFileIds().stream()
                            .map(fileMap::get)
                            .filter(Objects::nonNull)
                            .toList(),
                    b.getNote(),
                    b.getConfirmedAt(),
                    confirmedByNames.name(b.getConfirmedBy()),
                    b.getVersion(),
                    b.getCreatedAt(),
                    names.name(b.getCreatedBy()),
                    b.getUpdatedAt(),
                    names.name(b.getUpdatedBy()));
        };
    }

    /** 仕入ごとの支払（削除済みの支払・消込は除く、支払日順） */
    private Map<UUID, List<BillPayment>> payments(Set<UUID> billIds) {
        if (billIds.isEmpty()) return Map.of();
        return jdbc
                .sql("""
                        select a.bill_id, p.id, p.payment_date, p.method, a.amount, a.fee
                        from supplier_payment_allocation a join supplier_payment p on p.id = a.payment_id
                        where a.bill_id in (:ids) and a.deleted_at is null and p.deleted_at is null
                        order by p.payment_date, p.created_at""")
                .param("ids", billIds)
                .query((rs, n) -> Map.entry(
                        rs.getObject("bill_id", UUID.class),
                        new BillPayment(
                                rs.getObject("id", UUID.class),
                                rs.getObject("payment_date", LocalDate.class),
                                PaymentMethod.valueOf(rs.getString("method")),
                                rs.getBigDecimal("amount"),
                                rs.getBigDecimal("fee"))))
                .list()
                .stream()
                .collect(Collectors.groupingBy(
                        Map.Entry::getKey,
                        java.util.LinkedHashMap::new,
                        Collectors.mapping(Map.Entry::getValue, Collectors.toList())));
    }

    /** 数量・時間は末尾の 0 を付けない（1.00 → 1、160.0 → 160、0.50 → 0.5） */
    private static BigDecimal plain(BigDecimal v) {
        if (v == null) return null;
        var s = v.stripTrailingZeros();
        return s.scale() < 0 ? s.setScale(0, RoundingMode.UNNECESSARY) : s;
    }

    private static <T> Set<UUID> ids(Collection<T> items, Function<T, Collection<UUID>> f) {
        return items.stream()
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

    private SupplierBill find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.supplierBillNotFound"));
    }

    private Specification<SupplierBill> spec(SupplierBillQuery q) {
        var specs = new ArrayList<Specification<SupplierBill>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) -> {
                // 仕入先（コード・名称・カナ・略称）でも探せる
                var sub = query.subquery(UUID.class);
                var p = sub.from(Partner.class);
                sub.select(p.get("id"))
                        .where(cb.or(
                                cb.like(cb.lower(p.get("code")), like),
                                cb.like(cb.lower(p.get("name")), like),
                                cb.like(cb.lower(p.get("nameKana")), like),
                                cb.like(cb.lower(p.get("shortName")), like)));
                // 発注番号・件名でも探せる
                var orders = query.subquery(UUID.class);
                var o = orders.from(PurchaseOrder.class);
                orders.select(o.get("id"))
                        .where(cb.or(
                                cb.like(cb.lower(o.get("number")), like), cb.like(cb.lower(o.get("title")), like)));
                return cb.or(
                        cb.like(cb.lower(root.get("number")), like),
                        cb.like(cb.lower(root.get("supplierInvoiceNo")), like),
                        root.get("partnerId").in(sub),
                        root.get("purchaseOrderId").in(orders));
            });
        }
        if (q.month() != null && !q.month().isBlank()) {
            var month = month(q.month()).atDay(1);
            specs.add((root, query, cb) -> cb.equal(root.get("billingMonth"), month));
        }
        if (q.partnerId() != null) specs.add((root, query, cb) -> cb.equal(root.get("partnerId"), q.partnerId()));
        if (q.purchaseOrderId() != null)
            specs.add((root, query, cb) -> cb.equal(root.get("purchaseOrderId"), q.purchaseOrderId()));
        if (q.deptId() != null)
            specs.add((root, query, cb) -> {
                var sub = query.subquery(UUID.class);
                var o = sub.from(PurchaseOrder.class);
                sub.select(o.get("id")).where(cb.equal(o.get("deptId"), q.deptId()));
                return root.get("purchaseOrderId").in(sub);
            });
        if (q.status() != null && !q.status().isBlank()) {
            SupplierBillStatus status;
            try {
                status = SupplierBillStatus.from(q.status());
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("error.badRequest");
            }
            specs.add((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        if (q.paymentStatus() != null && !q.paymentStatus().isBlank()) {
            var ps = q.paymentStatus().trim().toLowerCase(Locale.ROOT);
            if (!Set.of("unpaid", "partial", "paid", "open").contains(ps))
                throw ApiException.badRequest("error.badRequest");
            specs.add((root, query, cb) -> {
                var confirmed = cb.equal(root.get("status"), SupplierBillStatus.CONFIRMED);
                var paid = root.<BigDecimal>get("paidAmount");
                var total = root.<BigDecimal>get("total");
                return switch (ps) {
                    case "unpaid" -> cb.and(confirmed, cb.lessThanOrEqualTo(paid, BigDecimal.ZERO), cb.gt(total, 0));
                    case "partial" -> cb.and(confirmed, cb.gt(paid, 0), cb.lessThan(paid, total));
                    case "paid" -> cb.and(confirmed, cb.greaterThanOrEqualTo(paid, total));
                    default -> cb.and(confirmed, cb.lessThan(paid, total));
                };
            });
        }
        if (q.dueTo() != null) specs.add((root, query, cb) -> cb.lessThanOrEqualTo(root.get("dueDate"), q.dueTo()));
        return Specification.allOf(specs);
    }
}
