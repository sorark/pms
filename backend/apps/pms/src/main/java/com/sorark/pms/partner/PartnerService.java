package com.sorark.pms.partner;

import com.sorark.pms.ai.AiConditionFilter;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.invoice.InvoiceRepository;
import com.sorark.pms.order.SalesOrderRepository;
import com.sorark.pms.partner.PartnerDtos.ContactRequest;
import com.sorark.pms.partner.PartnerDtos.ContactResponse;
import com.sorark.pms.partner.PartnerDtos.OwnerInfo;
import com.sorark.pms.partner.PartnerDtos.PartnerOption;
import com.sorark.pms.partner.PartnerDtos.PartnerQuery;
import com.sorark.pms.partner.PartnerDtos.PartnerRequest;
import com.sorark.pms.partner.PartnerDtos.PartnerResponse;
import com.sorark.pms.payment.PaymentRepository;
import com.sorark.pms.purchase.PurchaseOrderRepository;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.user.UserNames;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 取引先と先方担当者。取引先を削除すると担当者・振込口座も削除する（どちらも逻辑删除）。社員の所属会社として参照されている取引先は
 * 削除できず、協力会社の区分も外せない。受注の顧客になっている取引先も削除できず、顧客の区分を外せない。
 */
@Service
@Transactional(readOnly = true)
public class PartnerService {

    /** 允许排序的字段白名单 */
    private static final Set<String> SORTABLE = Set.of("code", "name", "nameKana", "createdAt", "updatedAt");

    private final PartnerRepository repository;
    private final PartnerContactRepository contacts;
    private final PartnerBankAccountService bankAccounts;
    private final EmployeeRepository employees;
    private final SalesOrderRepository orders;
    private final InvoiceRepository invoices;
    private final PaymentRepository payments;
    private final UserNames userNames;
    private final JdbcClient jdbc;

    private final AiConditionFilter aiConditions;
    private final PurchaseOrderRepository purchases;

    public PartnerService(
            PartnerRepository repository,
            PartnerContactRepository contacts,
            PartnerBankAccountService bankAccounts,
            EmployeeRepository employees,
            SalesOrderRepository orders,
            InvoiceRepository invoices,
            PaymentRepository payments,
            UserNames userNames,
            JdbcClient jdbc,
            AiConditionFilter aiConditions,
            PurchaseOrderRepository purchases) {
        this.repository = repository;
        this.contacts = contacts;
        this.bankAccounts = bankAccounts;
        this.employees = employees;
        this.orders = orders;
        this.invoices = invoices;
        this.payments = payments;
        this.userNames = userNames;
        this.jdbc = jdbc;
        this.aiConditions = aiConditions;
        this.purchases = purchases;
    }

    public PageResult<PartnerResponse> list(PartnerQuery q) {
        var sort = q.sort() == null || q.sort().isBlank() ? "code.asc" : q.sort();
        var page = repository.findAll(spec(q), Pageables.of(q.page(), q.pageSize(), sort, SORTABLE));
        var names = userNames.of(page.getContent());
        var owners = owners(page.getContent());
        return PageResult.of(page, p -> PartnerResponse.from(p, owners.get(p.getOwnerId()), names));
    }

    /**
     * 选择取引先的下拉框选项：ids 指定时按 ID 取（含取引停止），否则按关键字搜索取引中的取引先（type 为 customer / supplier 时只限该区分），
     * 最多 50 件
     */
    public List<PartnerOption> options(String keyword, String type, List<UUID> ids) {
        if (ids != null && !ids.isEmpty())
            return repository.findAllById(ids).stream()
                    .map(PartnerService::option)
                    .toList();
        var q = new PartnerQuery(1, 50, keyword, type, PartnerStatus.ACTIVE.value(), null, null, null);
        return repository
                .findAll(spec(q), Pageables.of(1, 50, "nameKana.asc", SORTABLE))
                .map(PartnerService::option)
                .getContent();
    }

    private static PartnerOption option(Partner p) {
        return new PartnerOption(p.getId(), p.getCode(), p.getName());
    }

    /** ID → 取引先（社員の所属会社のコード・名称の表示用，一次查询） */
    public Map<UUID, Partner> byIds(Collection<UUID> ids) {
        var result = new HashMap<UUID, Partner>();
        var set = ids.stream().filter(Objects::nonNull).collect(Collectors.toSet());
        if (!set.isEmpty()) repository.findAllById(set).forEach(p -> result.put(p.getId(), p));
        return result;
    }

    /** 社員の所属会社にできる取引先か（存在し、協力会社であること）。错误显示在 field 下 */
    public void requireSupplier(UUID id, String field) {
        var partner = repository
                .findById(id)
                .orElseThrow(
                        () -> ApiException.badRequest("error.partnerNotFound").withField(field));
        if (!partner.isSupplier())
            throw ApiException.badRequest("error.partnerNotSupplier").withField(field);
    }

    public PartnerResponse get(UUID id) {
        return toResponse(find(id));
    }

    @Transactional
    public PartnerResponse create(PartnerRequest request) {
        var r = request.normalized();
        validate(r, null);
        var partner = repository.save(new Partner(nextCode(), r));
        repository.flush();
        return toResponse(partner);
    }

    @Transactional
    public PartnerResponse update(UUID id, PartnerRequest request) {
        var r = request.normalized();
        var partner = find(id);
        OptimisticLock.check(r.version(), partner.getVersion());
        validate(r, id);
        partner.update(r);
        repository.flush(); // 让返回的 version 是更新后的值
        return toResponse(partner);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var partner = find(id);
        OptimisticLock.check(version, partner.getVersion());
        if (employees.existsByPartnerId(id)) throw ApiException.conflict("error.partnerInUse");
        if (orders.existsByPartnerId(id)) throw ApiException.conflict("error.partnerHasOrders");
        if (invoices.existsByPartnerId(id)) throw ApiException.conflict("error.partnerHasInvoices");
        if (payments.existsByPartnerId(id)) throw ApiException.conflict("error.partnerHasPayments");
        if (purchases.existsByPartnerId(id)) throw ApiException.conflict("error.partnerHasPurchases");
        contacts.deleteAll(contacts.findAllByPartnerId(id));
        bankAccounts.deleteByPartner(id);
        repository.delete(partner);
    }

    // ---------------------------------------------------------------- 先方担当者

    /** 主担当が先頭、以下カナ（未入力は氏名）順 */
    public List<ContactResponse> contacts(UUID partnerId) {
        find(partnerId);
        var list = contacts.findAllByPartnerId(partnerId).stream()
                .sorted(Comparator.comparing((PartnerContact c) -> !c.isPrimary())
                        .thenComparing(c -> c.getNameKana() != null ? c.getNameKana() : c.getName()))
                .toList();
        var names = userNames.of(list);
        return list.stream().map(c -> ContactResponse.from(c, names)).toList();
    }

    @Transactional
    public ContactResponse createContact(UUID partnerId, ContactRequest request) {
        var r = request.normalized();
        find(partnerId);
        if (r.primary()) clearPrimary(partnerId, null);
        var contact = contacts.save(new PartnerContact(partnerId, r));
        contacts.flush();
        return ContactResponse.from(contact, userNames.of(contact));
    }

    @Transactional
    public ContactResponse updateContact(UUID partnerId, UUID contactId, ContactRequest request) {
        var r = request.normalized();
        var contact = findContact(partnerId, contactId);
        OptimisticLock.check(r.version(), contact.getVersion());
        if (r.primary()) clearPrimary(partnerId, contactId);
        contact.update(r);
        contacts.flush();
        return ContactResponse.from(contact, userNames.of(contact));
    }

    @Transactional
    public void deleteContact(UUID partnerId, UUID contactId, long version) {
        var contact = findContact(partnerId, contactId);
        OptimisticLock.check(version, contact.getVersion());
        contacts.delete(contact);
    }

    /** 主担当は一人：他の担当者の主担当を外す */
    private void clearPrimary(UUID partnerId, UUID except) {
        contacts.findAllByPartnerId(partnerId).stream()
                .filter(c -> c.isPrimary() && !c.getId().equals(except))
                .forEach(PartnerContact::clearPrimary);
    }

    // ---------------------------------------------------------------- 内部

    /** 业务规则检查。id 为空表示新建 */
    private void validate(PartnerRequest r, UUID id) {
        // 区分はどれか一つ（項目に属さない業務エラー：表单上方に表示）
        if (!r.customer() && !r.supplier()) throw ApiException.badRequest("error.partnerTypeRequired");
        var terms = new Object[] {r.closingDay(), r.paymentMonth(), r.paymentDay()};
        var fields = new String[] {"closingDay", "paymentMonth", "paymentDay"};
        var given = java.util.Arrays.stream(terms).filter(Objects::nonNull).count();
        if (given > 0 && given < 3) {
            for (int i = 0; i < terms.length; i++)
                if (terms[i] == null)
                    throw ApiException.badRequest("error.paymentTermsIncomplete")
                            .withField(fields[i]);
        }
        if (r.corporateNumber() != null) {
            if (!CorporateNumber.isValid(r.corporateNumber()))
                throw ApiException.badRequest("validation.corporateNumber").withField("corporateNumber");
            if (id == null
                    ? repository.existsByCorporateNumber(r.corporateNumber())
                    : repository.existsByCorporateNumberAndIdNot(r.corporateNumber(), id))
                throw ApiException.conflict("error.corporateNumberExists").withField("corporateNumber");
        }
        // 社員の所属会社になっている取引先は協力会社の区分を外せない
        if (id != null && !r.supplier() && employees.existsByPartnerId(id))
            throw ApiException.conflict("error.partnerSupplierInUse").withField("supplier");
        // 発注先になっている取引先は協力会社の区分を外せない
        if (id != null && !r.supplier() && purchases.existsByPartnerId(id))
            throw ApiException.conflict("error.partnerSupplierHasPurchases").withField("supplier");
        // 受注の顧客になっている取引先は顧客の区分を外せない
        if (id != null && !r.customer() && orders.existsByPartnerId(id))
            throw ApiException.conflict("error.partnerCustomerInUse").withField("customer");
        if (r.ownerId() != null && !employees.existsById(r.ownerId()))
            throw ApiException.badRequest("error.employeeNotFound").withField("ownerId");
    }

    /** T001 形式（シーケンス partner_code_seq） */
    private String nextCode() {
        var n = jdbc.sql("select nextval('partner_code_seq')").query(Long.class).single();
        return "T%03d".formatted(n);
    }

    private PartnerResponse toResponse(Partner p) {
        return PartnerResponse.from(p, owners(List.of(p)).get(p.getOwnerId()), userNames.of(p));
    }

    /** 自社担当の社員コード・氏名（一次查询，已删除的社員不含）。ownerId 可能为 null，不用 Map.of */
    private Map<UUID, OwnerInfo> owners(Collection<Partner> partners) {
        var result = new HashMap<UUID, OwnerInfo>();
        var ids = partners.stream()
                .map(Partner::getOwnerId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        if (!ids.isEmpty())
            employees.findAllById(ids).forEach(e -> result.put(e.getId(), new OwnerInfo(e.getCode(), e.getName())));
        return result;
    }

    private Partner find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.partnerNotFound"));
    }

    private PartnerContact findContact(UUID partnerId, UUID contactId) {
        find(partnerId);
        return contacts.findByIdAndPartnerId(contactId, partnerId)
                .orElseThrow(() -> ApiException.notFound("error.partnerContactNotFound"));
    }

    private Specification<Partner> spec(PartnerQuery q) {
        var specs = new ArrayList<Specification<Partner>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) -> {
                // 自社担当（社員のコード・氏名・カナ）でも探せる：担当者は远程搜索的下拉框，AI 筛选只能通过关键字指定
                var owners = query.subquery(UUID.class);
                var e = owners.from(Employee.class);
                owners.select(e.get("id"))
                        .where(cb.or(
                                cb.like(cb.lower(e.get("code")), like),
                                cb.like(cb.lower(e.get("name")), like),
                                cb.like(cb.lower(e.get("nameKana")), like)));
                return cb.or(
                        cb.like(cb.lower(root.get("code")), like),
                        cb.like(cb.lower(root.get("name")), like),
                        cb.like(cb.lower(root.get("nameKana")), like),
                        cb.like(cb.lower(root.get("shortName")), like),
                        cb.like(cb.lower(root.get("nameEn")), like),
                        cb.like(cb.lower(root.get("shortNameEn")), like),
                        cb.like(root.get("corporateNumber"), like),
                        root.get("ownerId").in(owners));
            });
        }
        if (q.type() != null && !q.type().isBlank()) {
            switch (q.type().toLowerCase(Locale.ROOT)) {
                case "customer" -> specs.add((root, query, cb) -> cb.isTrue(root.get("customer")));
                case "supplier" -> specs.add((root, query, cb) -> cb.isTrue(root.get("supplier")));
                default -> throw ApiException.badRequest("error.badRequest");
            }
        }
        if (q.status() != null && !q.status().isBlank()) {
            PartnerStatus status;
            try {
                status = PartnerStatus.from(q.status());
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("error.badRequest");
            }
            specs.add((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        if (q.ownerId() != null) specs.add((root, query, cb) -> cb.equal(root.get("ownerId"), q.ownerId()));
        if (q.aiWhere() != null && !q.aiWhere().isBlank()) {
            // AI 条件：以用户的权限只读执行，换成 ID
            var ids = aiConditions.ids("partners", q.aiWhere());
            specs.add((root, query, cb) ->
                    ids.isEmpty() ? cb.disjunction() : root.get("id").in(ids));
        }
        return Specification.allOf(specs);
    }
}
