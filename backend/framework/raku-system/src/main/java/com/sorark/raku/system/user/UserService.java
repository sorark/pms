package com.sorark.raku.system.user;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.dept.DeptRepository;
import com.sorark.raku.system.role.Role;
import com.sorark.raku.system.role.RoleRepository;
import com.sorark.raku.system.user.UserDtos.UserCreateRequest;
import com.sorark.raku.system.user.UserDtos.UserOption;
import com.sorark.raku.system.user.UserDtos.UserOptionQuery;
import com.sorark.raku.system.user.UserDtos.UserQuery;
import com.sorark.raku.system.user.UserDtos.UserResponse;
import com.sorark.raku.system.user.UserDtos.UserUpdateRequest;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class UserService {

    private static final Set<String> SORTABLE = Set.of("username", "name", "createdAt", "updatedAt", "lastLoginAt");

    private final SysUserRepository repository;
    private final RoleRepository roles;
    private final DeptRepository depts;
    private final PasswordPolicy passwordPolicy;
    private final Clock clock;
    private final UserNames userNames;
    private final JdbcClient jdbc;

    public UserService(
            SysUserRepository repository,
            RoleRepository roles,
            DeptRepository depts,
            PasswordPolicy passwordPolicy,
            Clock clock,
            UserNames userNames,
            JdbcClient jdbc) {
        this.repository = repository;
        this.roles = roles;
        this.depts = depts;
        this.passwordPolicy = passwordPolicy;
        this.clock = clock;
        this.userNames = userNames;
        this.jdbc = jdbc;
    }

    public PageResult<UserResponse> list(UserQuery q) {
        var pageable = Pageables.of(q.page(), q.pageSize(), q.sort(), SORTABLE);
        var now = clock.instant();
        var page = repository.findAll(spec(q), pageable);
        var names = userNames.of(page.getContent());
        return PageResult.of(page, u -> UserResponse.from(u, now, names));
    }

    /** 选项最多返回条数 */
    static final int OPTION_LIMIT_MAX = 50;

    private static final int OPTION_LIMIT_DEFAULT = 20;

    public List<UserOption> options(UserOptionQuery q) {
        if (q.ids() != null && !q.ids().isEmpty()) {
            if (q.ids().size() > OPTION_LIMIT_MAX) throw ApiException.badRequest("error.badRequest");
            // 回显已选的值：已删除的用户也要显示（JPA 查询会排除逻辑删除的数据，所以用原生 SQL）
            return jdbc.sql("select id, username, name from sys.app_user where id in (:ids) order by username")
                    .param("ids", q.ids())
                    .query(UserOption.class)
                    .list();
        }
        var limit = Math.clamp(q.limit() == null ? OPTION_LIMIT_DEFAULT : q.limit(), 1, OPTION_LIMIT_MAX);
        Specification<SysUser> spec = (root, query, cb) -> cb.equal(root.get("status"), UserStatus.ACTIVE);
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + escapeLike(q.keyword().trim().toLowerCase(Locale.ROOT)) + "%";
            spec = spec.and((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("username")), like, '\\'),
                    cb.like(cb.lower(root.get("name")), like, '\\')));
        }
        return repository
                .findAll(spec, PageRequest.of(0, limit, Sort.by("username")))
                .map(UserOption::from)
                .getContent();
    }

    private static String escapeLike(String s) {
        return s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    public UserResponse get(UUID id) {
        return toResponse(find(id));
    }

    @Transactional
    public UserResponse create(UserCreateRequest r) {
        var username = r.username().trim();
        if (repository.existsByUsernameIgnoreCase(username))
            throw ApiException.conflict("error.usernameExists").withField("username");
        validateRefs(r.deptId(), r.roleIds());
        var user = new SysUser(
                        username, passwordPolicy.encode(r.password()), r.name().trim(), r.status())
                .update(
                        r.name().trim(),
                        blankToNull(r.email()),
                        blankToNull(r.phone()),
                        r.deptId(),
                        r.roleIds(),
                        r.status());
        return toResponse(repository.save(user));
    }

    @Transactional
    public UserResponse update(UUID id, UserUpdateRequest r, UUID currentUserId) {
        var user = find(id);
        OptimisticLock.check(r.version(), user.getVersion());
        validateRefs(r.deptId(), r.roleIds());
        if (id.equals(currentUserId) && r.status() != UserStatus.ACTIVE) {
            throw ApiException.badRequest("error.cannotDisableSelf");
        }
        boolean wasActiveAdmin = user.isActive() && user.getRoleIds().contains(adminRoleId());
        boolean staysActiveAdmin =
                r.status() == UserStatus.ACTIVE && r.roleIds().contains(adminRoleId());
        if (wasActiveAdmin && !staysActiveAdmin) ensureAnotherAdmin();
        user.update(
                r.name().trim(), blankToNull(r.email()), blankToNull(r.phone()), r.deptId(), r.roleIds(), r.status());
        repository.flush(); // 让返回的 version 是更新后的值
        return toResponse(user);
    }

    private UserResponse toResponse(SysUser user) {
        return UserResponse.from(user, clock.instant(), userNames.of(user));
    }

    @Transactional
    public void resetPassword(UUID id, String password) {
        find(id).changePassword(passwordPolicy.encode(password));
    }

    @Transactional
    public void delete(UUID id, long version, UUID currentUserId) {
        if (id.equals(currentUserId)) throw ApiException.badRequest("error.cannotDeleteSelf");
        var user = find(id);
        OptimisticLock.check(version, user.getVersion());
        if (user.isActive() && user.getRoleIds().contains(adminRoleId())) ensureAnotherAdmin();
        repository.delete(user);
    }

    private void validateRefs(UUID deptId, Set<UUID> roleIds) {
        if (deptId != null && !depts.existsById(deptId))
            throw ApiException.badRequest("error.deptNotFound").withField("deptId");
        if (roles.findAllByIdIn(roleIds).size() != roleIds.size())
            throw ApiException.badRequest("error.roleNotFound").withField("roleIds");
    }

    /** 系统中至少保留一个启用的超级管理员 */
    private void ensureAnotherAdmin() {
        if (repository.countActiveByRoleId(adminRoleId()) <= 1) throw ApiException.badRequest("error.lastAdmin");
    }

    private UUID adminRoleId() {
        return roles.findByCode(Role.ADMIN_CODE).map(Role::getId).orElse(null);
    }

    private SysUser find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.userNotFound"));
    }

    private static Specification<SysUser> spec(UserQuery q) {
        var specs = new ArrayList<Specification<SysUser>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("username")), like),
                    cb.like(cb.lower(root.get("name")), like),
                    cb.like(cb.lower(root.get("email")), like)));
        }
        if (q.status() != null && !q.status().isBlank()) {
            UserStatus status;
            try {
                status = UserStatus.from(q.status());
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("error.badRequest");
            }
            specs.add((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        if (q.deptId() != null) specs.add((root, query, cb) -> cb.equal(root.get("deptId"), q.deptId()));
        if (q.roleId() != null) {
            specs.add((root, query, cb) -> {
                query.distinct(true);
                return cb.equal(root.join("roleIds"), q.roleId());
            });
        }
        return Specification.allOf(specs);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}
