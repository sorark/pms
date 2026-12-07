package com.sorark.sample.customer;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.user.UserNames;
import com.sorark.sample.customer.CustomerDtos.CustomerQuery;
import com.sorark.sample.customer.CustomerDtos.CustomerRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerResponse;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class CustomerService {

    /** 允许排序的字段白名单，防止任意字段排序 */
    private static final Set<String> SORTABLE = Set.of("name", "email", "createdAt", "updatedAt");

    private final CustomerRepository repository;
    private final UserNames userNames;
    private final Currencies currencies;

    public CustomerService(CustomerRepository repository, UserNames userNames, Currencies currencies) {
        this.repository = repository;
        this.userNames = userNames;
        this.currencies = currencies;
    }

    public PageResult<CustomerResponse> list(CustomerQuery q) {
        var pageable = Pageables.of(q.page(), q.pageSize(), q.sort(), SORTABLE);
        var page = repository.findAll(spec(q), pageable);
        var names = userNames.of(page.getContent()); // 创建人、更新人姓名（一次查询）
        return PageResult.of(page, c -> CustomerResponse.from(c, names));
    }

    public CustomerResponse get(UUID id) {
        return toResponse(find(id));
    }

    @Transactional
    public CustomerResponse create(CustomerRequest request) {
        var r = request.normalized();
        var currency = currencies.resolve(r.currency()); // 省略时为默认币种，未启用的币种 400
        Money.requireScale(r.creditLimit(), currency);
        if (repository.existsByEmailIgnoreCase(r.email()))
            throw ApiException.conflict("error.emailExists").withField("email");
        checkContacts(r.contacts());
        var customer = new Customer(r.name(), r.email(), r.level(), r.status(), r.creditLimit(), currency);
        customer.replaceContacts(r.contacts());
        return toResponse(repository.save(customer));
    }

    @Transactional
    public CustomerResponse update(UUID id, CustomerRequest request) {
        var r = request.normalized();
        var customer = find(id);
        OptimisticLock.check(r.version(), customer.getVersion());
        var currency = currencies.resolve(r.currency());
        Money.requireScale(r.creditLimit(), currency);
        if (repository.existsByEmailIgnoreCaseAndIdNot(r.email(), id)) {
            throw ApiException.conflict("error.emailExists").withField("email");
        }
        checkContacts(r.contacts());
        customer.update(r.name(), r.email(), r.level(), r.status(), r.creditLimit(), currency);
        customer.replaceContacts(r.contacts());
        repository.flush(); // 让返回的 version 是更新后的值
        return toResponse(customer);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var customer = find(id);
        OptimisticLock.check(version, customer.getVersion());
        repository.delete(customer);
    }

    /** 同一客户的联系人姓名不能重复：错误显示在重复的那一行（明细行的字段名 contacts[i].name） */
    private static void checkContacts(List<CustomerContact> contacts) {
        var seen = new HashSet<String>();
        for (int i = 0; i < contacts.size(); i++) {
            if (!seen.add(contacts.get(i).name())) {
                throw ApiException.badRequest("error.contactDuplicate").withField("contacts[" + i + "].name");
            }
        }
    }

    private CustomerResponse toResponse(Customer customer) {
        return CustomerResponse.from(customer, userNames.of(customer));
    }

    private Customer find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.customerNotFound"));
    }

    private static Specification<Customer> spec(CustomerQuery q) {
        var specs = new ArrayList<Specification<Customer>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) ->
                    cb.or(cb.like(cb.lower(root.get("name")), like), cb.like(cb.lower(root.get("email")), like)));
        }
        if (q.level() != null && !q.level().isBlank()) {
            var level = parseEnum(() -> CustomerLevel.from(q.level()));
            specs.add((root, query, cb) -> cb.equal(root.get("level"), level));
        }
        if (q.status() != null && !q.status().isBlank()) {
            var status = parseEnum(() -> CustomerStatus.from(q.status()));
            specs.add((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        return Specification.allOf(specs);
    }

    private static <E> E parseEnum(Supplier<E> parser) {
        try {
            return parser.get();
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("error.badRequest");
        }
    }
}
