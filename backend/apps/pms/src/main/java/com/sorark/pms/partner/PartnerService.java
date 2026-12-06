package com.sorark.pms.partner;

import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.partner.PartnerDtos.ContactRequest;
import com.sorark.pms.partner.PartnerDtos.ContactResponse;
import com.sorark.pms.partner.PartnerDtos.OwnerInfo;
import com.sorark.pms.partner.PartnerDtos.PartnerQuery;
import com.sorark.pms.partner.PartnerDtos.PartnerRequest;
import com.sorark.pms.partner.PartnerDtos.PartnerResponse;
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

/** 取引先と先方担当者。取引先を削除すると担当者も削除する（どちらも逻辑删除）。 */
@Service
@Transactional(readOnly = true)
public class PartnerService {

    /** 允许排序的字段白名单 */
    private static final Set<String> SORTABLE = Set.of("code", "name", "nameKana", "createdAt", "updatedAt");

    private final PartnerRepository repository;
    private final PartnerContactRepository contacts;
    private final EmployeeRepository employees;
    private final UserNames userNames;
    private final JdbcClient jdbc;

    public PartnerService(
            PartnerRepository repository,
            PartnerContactRepository contacts,
            EmployeeRepository employees,
            UserNames userNames,
            JdbcClient jdbc) {
        this.repository = repository;
        this.contacts = contacts;
        this.employees = employees;
        this.userNames = userNames;
        this.jdbc = jdbc;
    }

    public PageResult<PartnerResponse> list(PartnerQuery q) {
        var sort = q.sort() == null || q.sort().isBlank() ? "code.asc" : q.sort();
        var page = repository.findAll(spec(q), Pageables.of(q.page(), q.pageSize(), sort, SORTABLE));
        var names = userNames.of(page.getContent());
        var owners = owners(page.getContent());
        return PageResult.of(page, p -> PartnerResponse.from(p, owners.get(p.getOwnerId()), names));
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
        contacts.deleteAll(contacts.findAllByPartnerId(id));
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
        if (r.ownerId() != null && !employees.existsById(r.ownerId()))
            throw ApiException.badRequest("error.employeeNotFound").withField("ownerId");
    }

    /** T00001 形式（シーケンス partner_code_seq） */
    private String nextCode() {
        var n = jdbc.sql("select nextval('partner_code_seq')").query(Long.class).single();
        return "T%05d".formatted(n);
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
            specs.add((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("code")), like),
                    cb.like(cb.lower(root.get("name")), like),
                    cb.like(cb.lower(root.get("nameKana")), like),
                    cb.like(cb.lower(root.get("shortName")), like),
                    cb.like(cb.lower(root.get("nameEn")), like),
                    cb.like(cb.lower(root.get("shortNameEn")), like),
                    cb.like(root.get("corporateNumber"), like)));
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
        return Specification.allOf(specs);
    }
}
