package com.sorark.pms.payable;

import com.sorark.pms.bill.SupplierBill;
import com.sorark.pms.bill.SupplierBillRepository;
import com.sorark.pms.bill.SupplierBillStatus;
import com.sorark.pms.company.CompanyService;
import com.sorark.pms.invoice.PaymentStatus;
import com.sorark.pms.order.OrderDtos.CodeName;
import com.sorark.pms.partner.Partner;
import com.sorark.pms.partner.PartnerRepository;
import com.sorark.pms.partner.TransferFeeBearer;
import com.sorark.pms.payable.SupplierPaymentDtos.OpenBillResponse;
import com.sorark.pms.payable.SupplierPaymentDtos.SupplierAllocationRequest;
import com.sorark.pms.payable.SupplierPaymentDtos.SupplierAllocationResponse;
import com.sorark.pms.payable.SupplierPaymentDtos.SupplierPaymentBatchRequest;
import com.sorark.pms.payable.SupplierPaymentDtos.SupplierPaymentQuery;
import com.sorark.pms.payable.SupplierPaymentDtos.SupplierPaymentRequest;
import com.sorark.pms.payable.SupplierPaymentDtos.SupplierPaymentResponse;
import com.sorark.pms.payment.PaymentMethod;
import com.sorark.pms.purchase.PurchaseOrder;
import com.sorark.pms.purchase.PurchaseOrderRepository;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.user.UserNames;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 支払（協力会社への支払）と仕入への消込。
 *
 * <p>業務規則：
 *
 * <ul>
 *   <li>消込できるのは同じ仕入先・同じ通貨の確定した仕入。支払額は消込額の合計
 *   <li>仕入ごとに 消込額 + 振込手数料（先方負担で差し引いた額） ≤ 残高（この支払の消込を除く）
 *   <li>支払の登録・変更・削除のたびに、関係する仕入の支払済み額（消込額 + 手数料の合計）を再計算する
 *   <li>一括登録：選んだ仕入を仕入先ごとに一回の振込にまとめ、先方負担の仕入先は自社情報の振込手数料を一回だけ差し引く
 * </ul>
 */
@Service
@Transactional(readOnly = true)
public class SupplierPaymentService {

    private static final Set<String> SORTABLE = Set.of("paymentDate", "amount", "createdAt", "updatedAt");

    private final SupplierPaymentRepository repository;
    private final SupplierBillRepository bills;
    private final PartnerRepository partners;
    private final PurchaseOrderRepository purchases;
    private final CompanyService company;
    private final Currencies currencies;
    private final UserNames userNames;
    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final Clock clock;

    public SupplierPaymentService(
            SupplierPaymentRepository repository,
            SupplierBillRepository bills,
            PartnerRepository partners,
            PurchaseOrderRepository purchases,
            CompanyService company,
            Currencies currencies,
            UserNames userNames,
            JdbcClient jdbc,
            RakuSystemProperties system,
            Clock clock) {
        this.repository = repository;
        this.bills = bills;
        this.partners = partners;
        this.purchases = purchases;
        this.company = company;
        this.currencies = currencies;
        this.userNames = userNames;
        this.jdbc = jdbc;
        this.system = system;
        this.clock = clock;
    }

    public PageResult<SupplierPaymentResponse> list(SupplierPaymentQuery q) {
        var sort = q.sort() == null || q.sort().isBlank() ? "paymentDate.desc" : q.sort();
        var page = repository.findAll(spec(q), Pageables.of(q.page(), q.pageSize(), sort, SORTABLE));
        var toResponse = responses(page.getContent());
        return PageResult.of(page, toResponse::apply);
    }

    public SupplierPaymentResponse get(UUID id) {
        var payment = find(id);
        return responses(List.of(payment)).apply(payment);
    }

    /** 全銀データの作成などで支払をまとめて読む（見つからないものがあれば 404） */
    List<SupplierPayment> findAll(Collection<UUID> ids) {
        var list = repository.findAllById(ids);
        if (list.size() != new HashSet<>(ids).size()) throw ApiException.notFound("error.supplierPaymentNotFound");
        return list;
    }

    @Transactional
    public SupplierPaymentResponse create(SupplierPaymentRequest request) {
        var r = request.normalized();
        var built = build(r, null);
        var payment = repository.save(new SupplierPayment(
                r.partnerId(), r.paymentDate(), built.currency(), r.method(), r.note(), built.allocations()));
        repository.flush();
        recalculate(built.billIds());
        return responses(List.of(payment)).apply(payment);
    }

    @Transactional
    public SupplierPaymentResponse update(UUID id, SupplierPaymentRequest request) {
        var r = request.normalized();
        var payment = find(id);
        OptimisticLock.check(r.version(), payment.getVersion());
        var before = billIds(payment.getAllocations());
        var built = build(r, payment);
        payment.update(r.partnerId(), r.paymentDate(), built.currency(), r.method(), r.note(), built.allocations());
        repository.flush();
        recalculate(union(before, built.billIds()));
        return responses(List.of(payment)).apply(payment);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var payment = find(id);
        OptimisticLock.check(version, payment.getVersion());
        var ids = billIds(payment.getAllocations());
        lock(ids);
        repository.delete(payment);
        repository.flush();
        recalculate(ids);
    }

    /**
     * 一括支払登録：選んだ仕入の残高を仕入先・通貨ごとに一回の振込として登録する。
     * 先方負担の仕入先は自社情報の振込手数料（既定の通貨のみ）を残高の最も大きい仕入から一回だけ差し引く。
     */
    @Transactional
    public List<SupplierPaymentResponse> batch(SupplierPaymentBatchRequest request) {
        var ids = new LinkedHashMap<UUID, Boolean>();
        request.billIds().forEach(id -> ids.put(id, true));
        var locked = lock(ids.keySet());
        var groups = new LinkedHashMap<List<Object>, List<SupplierBill>>();
        for (var id : ids.keySet()) {
            var bill = locked.get(id);
            if (bill == null) throw ApiException.notFound("error.supplierBillNotFound");
            if (bill.getStatus() != SupplierBillStatus.CONFIRMED
                    || bill.balance().signum() <= 0)
                throw new ApiException(HttpStatus.BAD_REQUEST, "error.supplierPaymentBillClosed", bill.getNumber())
                        .withField("billIds");
            groups.computeIfAbsent(List.of(bill.getPartnerId(), bill.getCurrency()), k -> new ArrayList<>())
                    .add(bill);
        }
        var partnerMap = partners
                .findAllById(groups.values().stream()
                        .map(l -> l.getFirst().getPartnerId())
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(Partner::getId, p -> p));
        var defaultFee = company.profile().map(c -> c.getTransferFee()).orElse(null);
        var created = new ArrayList<SupplierPayment>();
        for (var group : groups.values()) {
            var first = group.getFirst();
            var currency = first.getCurrency();
            var partner = partnerMap.get(first.getPartnerId());
            // 手数料：先方負担・既定の通貨・残高が手数料より大きい仕入があるときだけ
            BigDecimal fee = BigDecimal.ZERO;
            SupplierBill feeBill = null;
            if (partner != null
                    && partner.getTransferFeeBearer() == TransferFeeBearer.THEIRS
                    && defaultFee != null
                    && defaultFee.signum() > 0
                    && currency.equals(currencies.defaultCurrency())) {
                feeBill = group.stream()
                        .max(Comparator.comparing(SupplierBill::balance))
                        .filter(b -> b.balance().compareTo(defaultFee) > 0)
                        .orElse(null);
                if (feeBill != null) fee = defaultFee;
            }
            var allocations = new ArrayList<SupplierPaymentAllocation>();
            for (var bill : group) {
                var f = bill == feeBill ? fee : BigDecimal.ZERO;
                allocations.add(new SupplierPaymentAllocation(
                        bill.getId(), bill.balance().subtract(f), f));
            }
            created.add(repository.save(new SupplierPayment(
                    first.getPartnerId(), request.paymentDate(), currency, PaymentMethod.TRANSFER, null, allocations)));
        }
        repository.flush();
        recalculate(ids.keySet());
        var toResponse = responses(created);
        return created.stream().map(toResponse).toList();
    }

    /** 消込できる仕入：仕入先の確定した仕入で残高があるもの（paymentId の支払の消込は残高に戻す）。支払予定日順 */
    public List<OpenBillResponse> openBills(UUID partnerId, UUID paymentId) {
        var own = paymentId == null
                ? Map.<UUID, BigDecimal>of()
                : repository
                        .findById(paymentId)
                        .map(p -> settledBy(p.getAllocations()))
                        .orElse(Map.of());
        Specification<SupplierBill> spec = (root, query, cb) -> cb.and(
                cb.equal(root.get("partnerId"), partnerId), cb.equal(root.get("status"), SupplierBillStatus.CONFIRMED));
        var list = bills.findAll(spec, Sort.by("dueDate", "number"));
        var orderMap =
                orderNames(list.stream().map(SupplierBill::getPurchaseOrderId).collect(Collectors.toSet()));
        var today = today();
        var result = new ArrayList<OpenBillResponse>();
        for (var b : list) {
            var paid = b.getPaidAmount().subtract(own.getOrDefault(b.getId(), BigDecimal.ZERO));
            var balance = b.getTotal().subtract(paid);
            if (balance.signum() <= 0 && !own.containsKey(b.getId())) continue;
            var currency = b.getCurrency();
            result.add(new OpenBillResponse(
                    b.getId(),
                    b.getNumber(),
                    orderMap.get(b.getPurchaseOrderId()),
                    YearMonth.from(b.getBillingMonth()).toString(),
                    b.getSupplierInvoiceNo(),
                    b.getDueDate(),
                    currency,
                    Money.scaled(b.getTotal(), currency),
                    Money.scaled(balance, currency),
                    PaymentStatus.of(paid, b.getTotal()),
                    balance.signum() > 0 && b.getDueDate().isBefore(today)));
        }
        return result;
    }

    // ---------------------------------------------------------------- 検査・計算

    private record Built(java.util.Currency currency, List<SupplierPaymentAllocation> allocations, Set<UUID> billIds) {}

    /** 请求を検査する。消込先の仕入は行ロックしてから残高を確認する */
    private Built build(SupplierPaymentRequest r, SupplierPayment current) {
        var currency = currencies.resolve(r.currency());
        var partnerChanged = current == null || !r.partnerId().equals(current.getPartnerId());
        if (partnerChanged) {
            Partner partner = partners.findById(r.partnerId()).orElse(null);
            if (partner == null)
                throw ApiException.badRequest("error.partnerNotFound").withField("partnerId");
            if (!partner.isSupplier())
                throw ApiException.badRequest("error.partnerNotSupplier").withField("partnerId");
        }

        var ids =
                r.allocations().stream().map(SupplierAllocationRequest::billId).collect(Collectors.toSet());
        // 他の支払と同時に同じ仕入へ消込しても残高を超えないよう、仕入をロックしてから読む
        var billMap = lock(union(ids, current == null ? Set.of() : billIds(current.getAllocations())));
        var own = current == null ? Map.<UUID, BigDecimal>of() : settledBy(current.getAllocations());

        var seen = new HashSet<UUID>();
        var result = new ArrayList<SupplierPaymentAllocation>();
        var total = BigDecimal.ZERO;
        for (int i = 0; i < r.allocations().size(); i++) {
            var a = r.allocations().get(i);
            var fee = a.fee() == null ? BigDecimal.ZERO : a.fee();
            var bill = billMap.get(a.billId());
            if (bill == null
                    || !bill.getPartnerId().equals(r.partnerId())
                    || bill.getStatus() != SupplierBillStatus.CONFIRMED)
                throw ApiException.badRequest("error.supplierPaymentBillNotOpen")
                        .withField(field(i, "billId"));
            if (!bill.getCurrency().equals(currency))
                throw ApiException.badRequest("error.supplierPaymentCurrency").withField(field(i, "billId"));
            if (!seen.add(a.billId()))
                throw ApiException.badRequest("error.supplierPaymentBillDuplicated")
                        .withField(field(i, "billId"));
            requireScale(a.amount(), currency, field(i, "amount"));
            requireScale(fee, currency, field(i, "fee"));
            var settled = a.amount().add(fee);
            if (settled.signum() <= 0)
                throw ApiException.badRequest("error.paymentAllocationZero").withField(field(i, "amount"));
            var balance = bill.balance().add(own.getOrDefault(bill.getId(), BigDecimal.ZERO));
            if (settled.compareTo(balance) > 0)
                throw new ApiException(
                                HttpStatus.BAD_REQUEST,
                                "error.supplierPaymentOverBalance",
                                Money.scaled(balance, currency).toPlainString())
                        .withField(field(i, "amount"));
            total = total.add(a.amount());
            result.add(new SupplierPaymentAllocation(a.billId(), a.amount(), fee));
        }
        // 支払額（振り込む額）は 0 より大きいこと（手数料だけの支払はない）
        if (total.signum() <= 0)
            throw ApiException.badRequest("error.supplierPaymentZero").withField("allocations");
        return new Built(currency, result, ids);
    }

    /** 仕入の支払済み額を消込から再計算する（削除済みの支払・消込は除く） */
    private void recalculate(Collection<UUID> billIds) {
        if (billIds.isEmpty()) return;
        var sums = new HashMap<UUID, BigDecimal>();
        jdbc.sql("""
                        select a.bill_id, sum(a.amount + a.fee) as paid
                        from supplier_payment_allocation a join supplier_payment p on p.id = a.payment_id
                        where a.bill_id in (:ids) and a.deleted_at is null and p.deleted_at is null
                        group by a.bill_id""")
                .param("ids", billIds)
                .query((rs, n) -> Map.entry(rs.getObject("bill_id", UUID.class), rs.getBigDecimal("paid")))
                .list()
                .forEach(e -> sums.put(e.getKey(), e.getValue()));
        for (var bill : bills.findAllById(billIds)) bill.applyPaid(sums.getOrDefault(bill.getId(), BigDecimal.ZERO));
        bills.flush();
    }

    private Map<UUID, SupplierBill> lock(Collection<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        return bills.lockAllById(ids).stream().collect(Collectors.toMap(SupplierBill::getId, b -> b));
    }

    /** 支払の消込で仕入ごとに支払済みになった額 */
    private static Map<UUID, BigDecimal> settledBy(List<SupplierPaymentAllocation> allocations) {
        return allocations.stream()
                .collect(Collectors.toMap(
                        SupplierPaymentAllocation::billId, SupplierPaymentAllocation::settled, BigDecimal::add));
    }

    private static Set<UUID> billIds(List<SupplierPaymentAllocation> allocations) {
        return allocations.stream().map(SupplierPaymentAllocation::billId).collect(Collectors.toSet());
    }

    private static Set<UUID> union(Collection<UUID> a, Collection<UUID> b) {
        return Stream.concat(a.stream(), b.stream()).collect(Collectors.toSet());
    }

    private LocalDate today() {
        return LocalDate.now(clock.withZone(system.zone()));
    }

    private static void requireScale(BigDecimal amount, java.util.Currency currency, String field) {
        if (amount != null && amount.stripTrailingZeros().scale() > Money.digits(currency))
            throw new ApiException(
                            HttpStatus.BAD_REQUEST,
                            Money.SCALE_ERROR,
                            currency.getCurrencyCode(),
                            Money.digits(currency))
                    .withField(field);
    }

    private static String field(int i, String name) {
        return "allocations[" + i + "]." + name;
    }

    private SupplierPayment find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.supplierPaymentNotFound"));
    }

    private Map<UUID, CodeName> orderNames(Collection<UUID> ids) {
        return purchases.findAllById(ids).stream()
                .collect(Collectors.toMap(PurchaseOrder::getId, o -> new CodeName(o.getNumber(), o.getTitle())));
    }

    // ---------------------------------------------------------------- 响应

    private Function<SupplierPayment, SupplierPaymentResponse> responses(Collection<SupplierPayment> payments) {
        var names = userNames.of(payments);
        var partnerMap =
                partners
                        .findAllById(payments.stream()
                                .map(SupplierPayment::getPartnerId)
                                .collect(Collectors.toSet()))
                        .stream()
                        .collect(Collectors.toMap(Partner::getId, p -> p));
        var billMap = bills
                .findAllById(payments.stream()
                        .flatMap(p -> p.getAllocations().stream())
                        .map(SupplierPaymentAllocation::billId)
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(SupplierBill::getId, b -> b));
        var orderMap = orderNames(
                billMap.values().stream().map(SupplierBill::getPurchaseOrderId).collect(Collectors.toSet()));
        return p -> {
            var currency = p.getCurrency();
            var allocations = p.getAllocations().stream()
                    .map(a -> {
                        var b = billMap.get(a.billId());
                        // 残高はこの支払の消込を戻した額（編集画面の目安）
                        var balance = b == null ? BigDecimal.ZERO : b.balance().add(a.settled());
                        return new SupplierAllocationResponse(
                                a.billId(),
                                b == null ? null : b.getNumber(),
                                b == null ? null : orderMap.get(b.getPurchaseOrderId()),
                                b == null
                                        ? ""
                                        : YearMonth.from(b.getBillingMonth()).toString(),
                                b == null ? null : b.getDueDate(),
                                b == null ? BigDecimal.ZERO : Money.scaled(b.getTotal(), currency),
                                Money.scaled(balance, currency),
                                Money.scaled(a.amount(), currency),
                                Money.scaled(a.fee(), currency));
                    })
                    .toList();
            var partner = partnerMap.get(p.getPartnerId());
            return new SupplierPaymentResponse(
                    p.getId(),
                    p.getPartnerId(),
                    partner == null ? null : new CodeName(partner.getCode(), partner.getName()),
                    partner == null ? null : partner.getTransferFeeBearer(),
                    p.getPaymentDate(),
                    Money.scaled(p.getAmount(), currency),
                    Money.scaled(p.fee(), currency),
                    currency,
                    p.getMethod(),
                    p.getNote(),
                    allocations,
                    p.getVersion(),
                    p.getCreatedAt(),
                    names.name(p.getCreatedBy()),
                    p.getUpdatedAt(),
                    names.name(p.getUpdatedBy()));
        };
    }

    private Specification<SupplierPayment> spec(SupplierPaymentQuery q) {
        var specs = new ArrayList<Specification<SupplierPayment>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) -> {
                var sub = query.subquery(UUID.class);
                var partner = sub.from(Partner.class);
                sub.select(partner.get("id"))
                        .where(cb.or(
                                cb.like(cb.lower(partner.get("code")), like),
                                cb.like(cb.lower(partner.get("name")), like),
                                cb.like(cb.lower(partner.get("nameKana")), like),
                                cb.like(cb.lower(partner.get("shortName")), like)));
                return cb.or(root.get("partnerId").in(sub), cb.like(cb.lower(root.get("note")), like));
            });
        }
        if (q.partnerId() != null) specs.add((root, query, cb) -> cb.equal(root.get("partnerId"), q.partnerId()));
        if (q.from() != null)
            specs.add((root, query, cb) -> cb.greaterThanOrEqualTo(root.get("paymentDate"), q.from()));
        if (q.to() != null) specs.add((root, query, cb) -> cb.lessThanOrEqualTo(root.get("paymentDate"), q.to()));
        if (q.method() != null && !q.method().isBlank()) {
            PaymentMethod method;
            try {
                method = PaymentMethod.valueOf(q.method().trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("error.badRequest");
            }
            specs.add((root, query, cb) -> cb.equal(root.get("method"), method));
        }
        return Specification.allOf(specs);
    }
}
