package com.sorark.sample.user;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.error.ApiException;
import com.sorark.sample.user.UserDtos.UserQuery;
import com.sorark.sample.user.UserDtos.UserRequest;
import com.sorark.sample.user.UserDtos.UserResponse;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class UserService {

    private static final int MAX_PAGE_SIZE = 100;
    /** 允许排序的字段白名单，防止任意字段排序 */
    private static final Set<String> SORTABLE = Set.of("name", "email", "createdAt");

    private final UserRepository repository;

    public UserService(UserRepository repository) {
        this.repository = repository;
    }

    public PageResult<UserResponse> list(UserQuery q) {
        int page = q.page() == null || q.page() < 1 ? 1 : q.page();
        int size = q.pageSize() == null || q.pageSize() < 1 ? 10 : Math.min(q.pageSize(), MAX_PAGE_SIZE);
        var pageable = PageRequest.of(page - 1, size, parseSort(q.sort()));
        return PageResult.of(repository.findAll(spec(q), pageable), UserResponse::from);
    }

    public UserResponse get(UUID id) {
        return UserResponse.from(find(id));
    }

    @Transactional
    public UserResponse create(UserRequest request) {
        var r = request.normalized();
        if (repository.existsByEmailIgnoreCase(r.email())) throw ApiException.conflict("error.emailExists");
        return UserResponse.from(repository.save(new User(r.name(), r.email(), r.role(), r.status())));
    }

    @Transactional
    public UserResponse update(UUID id, UserRequest request) {
        var r = request.normalized();
        var user = find(id);
        if (repository.existsByEmailIgnoreCaseAndIdNot(r.email(), id)) {
            throw ApiException.conflict("error.emailExists");
        }
        user.update(r.name(), r.email(), r.role(), r.status());
        return UserResponse.from(user);
    }

    @Transactional
    public void delete(UUID id) {
        repository.delete(find(id));
    }

    private User find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.userNotFound"));
    }

    private static Specification<User> spec(UserQuery q) {
        var specs = new ArrayList<Specification<User>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) ->
                    cb.or(cb.like(cb.lower(root.get("name")), like), cb.like(cb.lower(root.get("email")), like)));
        }
        if (q.role() != null && !q.role().isBlank()) {
            var role = parseEnum(() -> UserRole.from(q.role()));
            specs.add((root, query, cb) -> cb.equal(root.get("role"), role));
        }
        if (q.status() != null && !q.status().isBlank()) {
            var status = parseEnum(() -> UserStatus.from(q.status()));
            specs.add((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        return Specification.allOf(specs);
    }

    private static <E> E parseEnum(java.util.function.Supplier<E> parser) {
        try {
            return parser.get();
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("error.badRequest");
        }
    }

    /** 默认按创建时间倒序；id 作为次级排序保证分页稳定 */
    private static Sort parseSort(String sort) {
        var fallback = Sort.by(Sort.Order.desc("createdAt"), Sort.Order.asc("id"));
        if (sort == null || sort.isBlank()) return fallback;
        var parts = sort.split("\\.");
        if (parts.length != 2 || !SORTABLE.contains(parts[0])) return fallback;
        var order = "desc".equalsIgnoreCase(parts[1]) ? Sort.Order.desc(parts[0]) : Sort.Order.asc(parts[0]);
        return Sort.by(order, Sort.Order.asc("id"));
    }
}
