package com.sorark.pms.employee;

import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.dept.DeptService;
import com.sorark.pms.employee.EmployeeDtos.EmployeeAccountRequest;
import com.sorark.pms.employee.EmployeeDtos.EmployeeOption;
import com.sorark.pms.employee.EmployeeDtos.EmployeeQuery;
import com.sorark.pms.employee.EmployeeDtos.EmployeeRequest;
import com.sorark.pms.employee.EmployeeDtos.EmployeeResponse;
import com.sorark.pms.partner.PartnerService;
import com.sorark.pms.position.PositionRepository;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.permission.SystemPermissions;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.raku.system.user.UserDtos.UserCreateRequest;
import com.sorark.raku.system.user.UserNames;
import com.sorark.raku.system.user.UserService;
import com.sorark.raku.system.user.UserStatus;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class EmployeeService {

    /** 允许排序的字段白名单 */
    private static final Set<String> SORTABLE =
            Set.of("code", "name", "nameKana", "hireDate", "retireDate", "createdAt", "updatedAt");

    private final EmployeeRepository repository;
    private final DeptRepository depts;
    private final DeptService deptService;
    private final PositionRepository positions;
    private final PartnerService partners;
    private final SysUserRepository users;
    private final EmployeeUserSync userSync;
    private final ApplicationEventPublisher events;
    private final UserService userService;
    private final UserNames userNames;
    private final RakuSystemProperties system;
    private final Clock clock;

    public EmployeeService(
            EmployeeRepository repository,
            DeptRepository depts,
            DeptService deptService,
            PositionRepository positions,
            PartnerService partners,
            SysUserRepository users,
            EmployeeUserSync userSync,
            ApplicationEventPublisher events,
            UserService userService,
            UserNames userNames,
            RakuSystemProperties system,
            Clock clock) {
        this.repository = repository;
        this.depts = depts;
        this.deptService = deptService;
        this.positions = positions;
        this.partners = partners;
        this.users = users;
        this.userSync = userSync;
        this.events = events;
        this.userService = userService;
        this.userNames = userNames;
        this.system = system;
        this.clock = clock;
    }

    public PageResult<EmployeeResponse> list(EmployeeQuery q) {
        var sort = q.sort() == null || q.sort().isBlank() ? "code.asc" : q.sort();
        var pageable = Pageables.of(q.page(), q.pageSize(), sort, SORTABLE);
        var today = today();
        var page = repository.findAll(spec(q, today), pageable);
        var names = userNames.of(page.getContent());
        var usernames = usernames(page.getContent());
        var partnersById = partners.byIds(
                page.getContent().stream().map(Employee::getPartnerId).toList());
        return PageResult.of(
                page,
                e -> EmployeeResponse.from(
                        e, today, usernames.get(e.getUserId()), partnersById.get(e.getPartnerId()), names));
    }

    /**
     * 选择社員的下拉框选项：ids 指定时按 ID 取（含已退職），否则按关键字搜索在籍社員，最多 50 件
     */
    public List<EmployeeOption> options(String keyword, List<UUID> ids) {
        if (ids != null && !ids.isEmpty())
            return repository.findAllById(ids).stream().map(this::option).toList();
        var q = new EmployeeQuery(1, 50, keyword, null, null, null, EmployeeStatus.ACTIVE.value(), null, null);
        return repository
                .findAll(spec(q, today()), Pageables.of(1, 50, "code.asc", SORTABLE))
                .map(this::option)
                .getContent();
    }

    private EmployeeOption option(Employee e) {
        return new EmployeeOption(e.getId(), e.getCode(), e.getName());
    }

    public EmployeeResponse get(UUID id) {
        return toResponse(find(id));
    }

    @Transactional
    public EmployeeResponse create(EmployeeRequest request) {
        var r = request.normalized();
        validate(r, null, null);
        var userId = newAccount(r);
        var employee = new Employee(r);
        if (userId != null) employee.linkUser(userId);
        repository.save(employee);
        repository.flush();
        events.publishEvent(new EmployeeChanged(employee.getId()));
        return toResponse(employee);
    }

    @Transactional
    public EmployeeResponse update(UUID id, EmployeeRequest request) {
        var r = request.normalized();
        var employee = find(id);
        OptimisticLock.check(r.version(), employee.getVersion());
        validate(r, id, employee.getPartnerId());
        // 还没有账号时可以在编辑中创建（已有账号时 409）
        if (r.account() != null && employee.getUserId() != null) throw ApiException.conflict("error.accountExists");
        // 账号先创建：创建用户时的查询会自动 flush，社員在此之后修改，版本号只加 1
        var userId = newAccount(r);
        var beforeEmail = employee.getEmail();
        var beforePhone = employee.getPhone();
        employee.update(r);
        if (userId != null) employee.linkUser(userId);
        else userSync.sync(employee, beforeEmail, beforePhone);
        repository.flush(); // 让返回的 version 是更新后的值
        events.publishEvent(new EmployeeChanged(employee.getId()));
        return toResponse(employee);
    }

    /**
     * 创建登录账号并关联到社員（姓名、邮箱、电话取自社員）。用户名重复、密码太短等错误显示在对应输入项下，
     * 任何一步失败都不会留下账号（同一事务）。
     */
    @Transactional
    public EmployeeResponse createAccount(UUID id, EmployeeAccountRequest r) {
        var employee = find(id);
        OptimisticLock.check(r.version(), employee.getVersion());
        if (employee.getUserId() != null) throw ApiException.conflict("error.accountExists");
        employee.linkUser(createUser(
                employee.getName(), employee.getEmail(), employee.getPhone(), r.username(), r.roleIds(), ""));
        repository.flush();
        return toResponse(employee);
    }

    /**
     * 请求中带 account 时创建登录账号，返回用户 ID（姓名、邮箱、电话取自请求）。与「创建登录账号」接口相同，需要用户编辑权限；
     * 同一事务，社員保存失败时账号也回滚。
     */
    private UUID newAccount(EmployeeRequest r) {
        var account = r.account();
        if (account == null) return null;
        if (!hasAuthority(SystemPermissions.USER_EDIT)) throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
        if (r.userId() != null) throw ApiException.badRequest("error.badRequest");
        return createUser(r.name(), r.email(), r.phone(), account.username(), account.roleIds(), "account.");
    }

    /**
     * 创建登录账号（姓名、邮箱、电话取自社員），返回用户 ID。密码由本人通过设置密码链接设置（画面上接着发出链接）。
     *
     * @param fieldPrefix 错误所属输入项的前缀（新建社員时账号在 account 下）
     */
    private UUID createUser(
            String name, String email, String phone, String username, Set<UUID> roleIds, String fieldPrefix) {
        try {
            return userService
                    .create(new UserCreateRequest(username, name, email, phone, roleIds, UserStatus.ACTIVE))
                    .id();
        } catch (ApiException e) {
            throw e.field() == null ? e : e.withField(fieldPrefix + e.field());
        }
    }

    @Transactional
    public void delete(UUID id, long version) {
        var employee = find(id);
        OptimisticLock.check(version, employee.getVersion());
        repository.delete(employee);
    }

    /**
     * 业务规则检查（各错误显示在对应输入项下）。id 为空表示新建。所属会社は変更した場合だけ協力会社かどうかを確認する（後から区分が変わった
     * 取引先のままでも他の項目は保存できるように）
     */
    private void validate(EmployeeRequest r, UUID id, UUID currentPartnerId) {
        if (r.partnerId() != null && !r.partnerId().equals(currentPartnerId))
            partners.requireSupplier(r.partnerId(), "partnerId");
        if (r.retireDate() != null && r.retireDate().isBefore(r.hireDate()))
            throw ApiException.badRequest("error.retireBeforeHire").withField("retireDate");
        if (id == null
                ? repository.existsByCodeIgnoreCase(r.code())
                : repository.existsByCodeIgnoreCaseAndIdNot(r.code(), id))
            throw ApiException.conflict("error.codeExists").withField("code");
        if (r.email() != null
                && (id == null
                        ? repository.existsByEmailIgnoreCase(r.email())
                        : repository.existsByEmailIgnoreCaseAndIdNot(r.email(), id)))
            throw ApiException.conflict("error.emailExists").withField("email");
        if (r.deptId() != null && !depts.existsById(r.deptId()))
            throw ApiException.badRequest("error.deptNotFound").withField("deptId");
        if (r.positionId() != null && !positions.existsById(r.positionId()))
            throw ApiException.badRequest("error.positionNotFound").withField("positionId");
        if (r.userId() != null) {
            if (!users.existsById(r.userId()))
                throw ApiException.badRequest("error.userNotFound").withField("userId");
            if (id == null ? repository.existsByUserId(r.userId()) : repository.existsByUserIdAndIdNot(r.userId(), id))
                throw ApiException.conflict("error.userLinked").withField("userId");
        }
    }

    private EmployeeResponse toResponse(Employee e) {
        var partner = e.getPartnerId() == null
                ? null
                : partners.byIds(List.of(e.getPartnerId())).get(e.getPartnerId());
        return EmployeeResponse.from(e, today(), usernames(List.of(e)).get(e.getUserId()), partner, userNames.of(e));
    }

    private LocalDate today() {
        return LocalDate.now(clock.withZone(system.zone()));
    }

    /** 关联账号的用户名（一次查询） */
    private Map<UUID, String> usernames(Collection<Employee> employees) {
        var ids = employees.stream()
                .map(Employee::getUserId)
                .filter(Objects::nonNull)
                .toList();
        var result = new HashMap<UUID, String>(); // userId 可能为 null，不能用 Map.of
        if (!ids.isEmpty()) users.findAllById(ids).forEach(u -> result.put(u.getId(), u.getUsername()));
        return result;
    }

    private static boolean hasAuthority(String authority) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getAuthorities().stream().anyMatch(a -> authority.equals(a.getAuthority()));
    }

    private Employee find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.employeeNotFound"));
    }

    private Specification<Employee> spec(EmployeeQuery q, LocalDate today) {
        var specs = new ArrayList<Specification<Employee>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) -> cb.or(
                    cb.like(cb.lower(root.get("code")), like),
                    cb.like(cb.lower(root.get("name")), like),
                    cb.like(cb.lower(root.get("nameKana")), like),
                    cb.like(cb.lower(root.get("nameRomaji")), like),
                    cb.like(cb.lower(root.get("email")), like)));
        }
        if (q.type() != null && !q.type().isBlank()) {
            var type = parseEnum(() -> EmployeeType.from(q.type()));
            specs.add((root, query, cb) -> cb.equal(root.get("type"), type));
        }
        if (q.deptId() != null) {
            var ids = deptService.selfAndDescendants(q.deptId());
            specs.add((root, query, cb) -> root.get("deptId").in(ids));
        }
        if (q.partnerId() != null) specs.add((root, query, cb) -> cb.equal(root.get("partnerId"), q.partnerId()));
        if (q.positionId() != null) specs.add((root, query, cb) -> cb.equal(root.get("positionId"), q.positionId()));
        if (q.status() != null && !q.status().isBlank()) {
            var status = parseEnum(() -> EmployeeStatus.from(q.status()));
            specs.add((root, query, cb) -> status == EmployeeStatus.RETIRED
                    ? cb.lessThan(root.get("retireDate"), today)
                    : cb.or(cb.isNull(root.get("retireDate")), cb.greaterThanOrEqualTo(root.get("retireDate"), today)));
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
