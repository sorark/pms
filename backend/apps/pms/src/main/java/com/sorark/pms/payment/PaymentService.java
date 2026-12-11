package com.sorark.pms.payment;

import com.sorark.pms.ai.AiConditionFilter;
import com.sorark.pms.invoice.Invoice;
import com.sorark.pms.invoice.InvoiceRepository;
import com.sorark.pms.invoice.InvoiceStatus;
import com.sorark.pms.invoice.PaymentStatus;
import com.sorark.pms.order.OrderDtos.CodeName;
import com.sorark.pms.partner.Partner;
import com.sorark.pms.partner.PartnerRepository;
import com.sorark.pms.payment.PaymentDtos.AllocationResponse;
import com.sorark.pms.payment.PaymentDtos.OpenInvoiceResponse;
import com.sorark.pms.payment.PaymentDtos.PaymentQuery;
import com.sorark.pms.payment.PaymentDtos.PaymentRequest;
import com.sorark.pms.payment.PaymentDtos.PaymentResponse;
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
import java.util.HashMap;
import java.util.HashSet;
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
 * 入金と消込。
 *
 * <p>業務規則：
 *
 * <ul>
 *   <li>消込できるのは同じ顧客・同じ通貨の確定した請求書
 *   <li>請求書ごとに 消込額 + 振込手数料 ≤ 残高（この入金の消込を除く）、消込額の合計 ≤ 入金額（残りは未消込）
 *   <li>入金の登録・変更・削除のたびに、関係する請求書の入金済み額（消込額 + 手数料の合計）を再計算する
 * </ul>
 */
@Service
@Transactional(readOnly = true)
public class PaymentService {

    private static final Set<String> SORTABLE = Set.of("paymentDate", "amount", "createdAt", "updatedAt");

    private final PaymentRepository repository;
    private final InvoiceRepository invoices;
    private final PartnerRepository partners;
    private final Currencies currencies;
    private final UserNames userNames;
    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final Clock clock;

    private final AiConditionFilter aiConditions;

    public PaymentService(
            PaymentRepository repository,
            InvoiceRepository invoices,
            PartnerRepository partners,
            Currencies currencies,
            UserNames userNames,
            JdbcClient jdbc,
            RakuSystemProperties system,
            Clock clock,
            AiConditionFilter aiConditions) {
        this.repository = repository;
        this.invoices = invoices;
        this.partners = partners;
        this.currencies = currencies;
        this.userNames = userNames;
        this.jdbc = jdbc;
        this.system = system;
        this.clock = clock;
        this.aiConditions = aiConditions;
    }

    public PageResult<PaymentResponse> list(PaymentQuery q) {
        var sort = q.sort() == null || q.sort().isBlank() ? "paymentDate.desc" : q.sort();
        var page = repository.findAll(spec(q), Pageables.of(q.page(), q.pageSize(), sort, SORTABLE));
        var toResponse = responses(page.getContent());
        return PageResult.of(page, toResponse::apply);
    }

    public PaymentResponse get(UUID id) {
        var payment = find(id);
        return responses(List.of(payment)).apply(payment);
    }

    @Transactional
    public PaymentResponse create(PaymentRequest request) {
        var r = request.normalized();
        var built = build(r, null);
        var payment = repository.save(new Payment(built.header(), built.allocations()));
        repository.flush();
        recalculate(built.invoiceIds());
        return responses(List.of(payment)).apply(payment);
    }

    @Transactional
    public PaymentResponse update(UUID id, PaymentRequest request) {
        var r = request.normalized();
        var payment = find(id);
        OptimisticLock.check(r.version(), payment.getVersion());
        var before = invoiceIds(payment.getAllocations());
        var built = build(r, payment);
        payment.update(built.header(), built.allocations());
        repository.flush();
        recalculate(union(before, built.invoiceIds()));
        return responses(List.of(payment)).apply(payment);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var payment = find(id);
        OptimisticLock.check(version, payment.getVersion());
        var ids = invoiceIds(payment.getAllocations());
        lock(ids);
        repository.delete(payment);
        repository.flush();
        recalculate(ids);
    }

    /** 消込できる請求書：顧客の確定した請求書で残高があるもの（paymentId の入金の消込は残高に戻す）。支払期限順 */
    public List<OpenInvoiceResponse> openInvoices(UUID partnerId, UUID paymentId) {
        var own = paymentId == null
                ? Map.<UUID, BigDecimal>of()
                : repository
                        .findById(paymentId)
                        .map(p -> settledBy(p.getAllocations()))
                        .orElse(Map.of());
        Specification<Invoice> spec = (root, query, cb) ->
                cb.and(cb.equal(root.get("partnerId"), partnerId), cb.equal(root.get("status"), InvoiceStatus.ISSUED));
        var today = today();
        var result = new ArrayList<OpenInvoiceResponse>();
        for (var i : invoices.findAll(spec, Sort.by("dueDate", "number"))) {
            var paid = i.getPaidAmount().subtract(own.getOrDefault(i.getId(), BigDecimal.ZERO));
            var balance = i.getTotal().subtract(paid);
            if (balance.signum() <= 0 && !own.containsKey(i.getId())) continue;
            var currency = i.getCurrency();
            result.add(new OpenInvoiceResponse(
                    i.getId(),
                    i.getNumber(),
                    i.getTitle(),
                    YearMonth.from(i.getBillingMonth()).toString(),
                    i.getDueDate(),
                    currency,
                    Money.scaled(i.getTotal(), currency),
                    Money.scaled(balance, currency),
                    PaymentStatus.of(paid, i.getTotal()),
                    balance.signum() > 0 && i.getDueDate().isBefore(today)));
        }
        return result;
    }

    // ---------------------------------------------------------------- 検査・計算

    private record Built(Payment.Header header, List<PaymentAllocation> allocations, Set<UUID> invoiceIds) {}

    /** 请求を検査する。消込先の請求書は行ロックしてから残高を確認する */
    private Built build(PaymentRequest r, Payment current) {
        var currency = currencies.resolve(r.currency());
        var partnerChanged = current == null || !r.partnerId().equals(current.getPartnerId());
        if (partnerChanged) {
            Partner partner = partners.findById(r.partnerId()).orElse(null);
            if (partner == null)
                throw ApiException.badRequest("error.partnerNotFound").withField("partnerId");
            if (!partner.isCustomer())
                throw ApiException.badRequest("error.partnerNotCustomer").withField("partnerId");
        }
        requireScale(r.amount(), currency, "amount");

        var ids = r.allocations().stream()
                .map(PaymentDtos.AllocationRequest::invoiceId)
                .collect(Collectors.toSet());
        // 他の入金と同時に同じ請求書へ消込しても残高を超えないよう、請求書をロックしてから読む
        var invoiceMap = lock(union(ids, current == null ? Set.of() : invoiceIds(current.getAllocations())));
        var own = current == null ? Map.<UUID, BigDecimal>of() : settledBy(current.getAllocations());

        var seen = new HashSet<UUID>();
        var result = new ArrayList<PaymentAllocation>();
        var allocated = BigDecimal.ZERO;
        for (int i = 0; i < r.allocations().size(); i++) {
            var a = r.allocations().get(i);
            var fee = a.fee() == null ? BigDecimal.ZERO : a.fee();
            var invoice = invoiceMap.get(a.invoiceId());
            if (invoice == null
                    || !invoice.getPartnerId().equals(r.partnerId())
                    || invoice.getStatus() != InvoiceStatus.ISSUED)
                throw ApiException.badRequest("error.paymentInvoiceNotOpen").withField(field(i, "invoiceId"));
            if (!invoice.getCurrency().equals(currency))
                throw ApiException.badRequest("error.paymentCurrency").withField(field(i, "invoiceId"));
            if (!seen.add(a.invoiceId()))
                throw ApiException.badRequest("error.paymentInvoiceDuplicated").withField(field(i, "invoiceId"));
            requireScale(a.amount(), currency, field(i, "amount"));
            requireScale(fee, currency, field(i, "fee"));
            var settled = a.amount().add(fee);
            if (settled.signum() <= 0)
                throw ApiException.badRequest("error.paymentAllocationZero").withField(field(i, "amount"));
            var balance = invoice.getTotal()
                    .subtract(invoice.getPaidAmount())
                    .add(own.getOrDefault(invoice.getId(), BigDecimal.ZERO));
            if (settled.compareTo(balance) > 0)
                throw new ApiException(
                                HttpStatus.BAD_REQUEST,
                                "error.paymentOverBalance",
                                Money.scaled(balance, currency).toPlainString())
                        .withField(field(i, "amount"));
            allocated = allocated.add(a.amount());
            result.add(new PaymentAllocation(a.invoiceId(), a.amount(), fee));
        }
        if (allocated.compareTo(r.amount()) > 0)
            throw ApiException.badRequest("error.paymentOverAllocated").withField("allocations");
        var header = new Payment.Header(r.partnerId(), r.paymentDate(), r.amount(), currency, r.method(), r.note());
        return new Built(header, result, ids);
    }

    /** 請求書の入金済み額を消込から再計算する（削除済みの入金・消込は除く） */
    private void recalculate(Collection<UUID> invoiceIds) {
        if (invoiceIds.isEmpty()) return;
        var sums = new HashMap<UUID, BigDecimal>();
        jdbc.sql("""
                        select a.invoice_id, sum(a.amount + a.fee) as paid
                        from payment_allocation a join payment p on p.id = a.payment_id
                        where a.invoice_id in (:ids) and a.deleted_at is null and p.deleted_at is null
                        group by a.invoice_id""")
                .param("ids", invoiceIds)
                .query((rs, n) -> Map.entry(rs.getObject("invoice_id", UUID.class), rs.getBigDecimal("paid")))
                .list()
                .forEach(e -> sums.put(e.getKey(), e.getValue()));
        for (var invoice : invoices.findAllById(invoiceIds))
            invoice.applyPaid(sums.getOrDefault(invoice.getId(), BigDecimal.ZERO));
        invoices.flush();
    }

    private Map<UUID, Invoice> lock(Collection<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        return invoices.lockAllById(ids).stream().collect(Collectors.toMap(Invoice::getId, i -> i));
    }

    /** 入金の消込で請求書ごとに入金済みになった額 */
    private static Map<UUID, BigDecimal> settledBy(List<PaymentAllocation> allocations) {
        return allocations.stream()
                .collect(Collectors.toMap(PaymentAllocation::invoiceId, PaymentAllocation::settled, BigDecimal::add));
    }

    private static Set<UUID> invoiceIds(List<PaymentAllocation> allocations) {
        return allocations.stream().map(PaymentAllocation::invoiceId).collect(Collectors.toSet());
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

    private Payment find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.paymentNotFound"));
    }

    // ---------------------------------------------------------------- 响应

    private Function<Payment, PaymentResponse> responses(Collection<Payment> payments) {
        var names = userNames.of(payments);
        var partnerMap =
                partners
                        .findAllById(
                                payments.stream().map(Payment::getPartnerId).collect(Collectors.toSet()))
                        .stream()
                        .collect(Collectors.toMap(Partner::getId, p -> new CodeName(p.getCode(), p.getName())));
        var invoiceMap = invoices
                .findAllById(payments.stream()
                        .flatMap(p -> p.getAllocations().stream())
                        .map(PaymentAllocation::invoiceId)
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(Invoice::getId, i -> i));
        return p -> {
            var currency = p.getCurrency();
            var allocations = p.getAllocations().stream()
                    .map(a -> {
                        var i = invoiceMap.get(a.invoiceId());
                        // 残高はこの入金の消込を戻した額（編集画面の目安）
                        var balance = i == null
                                ? BigDecimal.ZERO
                                : i.getTotal().subtract(i.getPaidAmount()).add(a.settled());
                        return new AllocationResponse(
                                a.invoiceId(),
                                i == null ? null : i.getNumber(),
                                i == null ? "" : i.getTitle(),
                                i == null
                                        ? ""
                                        : YearMonth.from(i.getBillingMonth()).toString(),
                                i == null ? null : i.getDueDate(),
                                i == null ? BigDecimal.ZERO : Money.scaled(i.getTotal(), currency),
                                Money.scaled(balance, currency),
                                Money.scaled(a.amount(), currency),
                                Money.scaled(a.fee(), currency));
                    })
                    .toList();
            var allocated = p.allocated();
            return new PaymentResponse(
                    p.getId(),
                    p.getPartnerId(),
                    partnerMap.get(p.getPartnerId()),
                    p.getPaymentDate(),
                    Money.scaled(p.getAmount(), currency),
                    currency,
                    p.getMethod(),
                    p.getNote(),
                    allocations,
                    Money.scaled(allocated, currency),
                    Money.scaled(p.getAmount().subtract(allocated), currency),
                    p.getVersion(),
                    p.getCreatedAt(),
                    names.name(p.getCreatedBy()),
                    p.getUpdatedAt(),
                    names.name(p.getUpdatedBy()));
        };
    }

    private Specification<Payment> spec(PaymentQuery q) {
        var specs = new ArrayList<Specification<Payment>>();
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
        if (Boolean.TRUE.equals(q.unallocated()))
            // 消込額の合計が入金額に満たない（消込がない入金を含む）
            specs.add((root, query, cb) -> {
                var sub = query.subquery(UUID.class);
                var p = sub.from(Payment.class);
                var a = p.join("allocations");
                sub.select(p.get("id"))
                        .groupBy(p.get("id"), p.get("amount"))
                        .having(cb.greaterThanOrEqualTo(cb.sum(a.<BigDecimal>get("amount")), p.get("amount")));
                return cb.not(root.get("id").in(sub));
            });
        if (q.aiWhere() != null && !q.aiWhere().isBlank()) {
            // AI 条件：以用户的权限只读执行，换成 ID
            var ids = aiConditions.ids("payments", q.aiWhere());
            specs.add((root, query, cb) ->
                    ids.isEmpty() ? cb.disjunction() : root.get("id").in(ids));
        }
        return Specification.allOf(specs);
    }
}
