package com.sorark.sample.customer;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.sample.customer.CustomerDtos.CustomerQuery;
import com.sorark.sample.customer.CustomerDtos.CustomerRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerResponse;
import java.util.ArrayList;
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
    private static final Set<String> SORTABLE = Set.of("name", "email", "createdAt");

    private final CustomerRepository repository;

    public CustomerService(CustomerRepository repository) {
        this.repository = repository;
    }

    public PageResult<CustomerResponse> list(CustomerQuery q) {
        var pageable = Pageables.of(q.page(), q.pageSize(), q.sort(), SORTABLE);
        return PageResult.of(repository.findAll(spec(q), pageable), CustomerResponse::from);
    }

    public CustomerResponse get(UUID id) {
        return CustomerResponse.from(find(id));
    }

    @Transactional
    public CustomerResponse create(CustomerRequest request) {
        var r = request.normalized();
        if (repository.existsByEmailIgnoreCase(r.email())) throw ApiException.conflict("error.emailExists");
        return CustomerResponse.from(repository.save(new Customer(r.name(), r.email(), r.level(), r.status())));
    }

    @Transactional
    public CustomerResponse update(UUID id, CustomerRequest request) {
        var r = request.normalized();
        var customer = find(id);
        OptimisticLock.check(r.version(), customer.getVersion());
        if (repository.existsByEmailIgnoreCaseAndIdNot(r.email(), id)) {
            throw ApiException.conflict("error.emailExists");
        }
        customer.update(r.name(), r.email(), r.level(), r.status());
        repository.flush(); // 让返回的 version 是更新后的值
        return CustomerResponse.from(customer);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var customer = find(id);
        OptimisticLock.check(version, customer.getVersion());
        repository.delete(customer);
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
