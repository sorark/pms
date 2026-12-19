package com.sorark.pms.project;

import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.order.OrderDtos.CodeName;
import com.sorark.pms.order.SalesOrderRepository;
import com.sorark.pms.partner.Partner;
import com.sorark.pms.partner.PartnerRepository;
import com.sorark.pms.project.ProjectDtos.ProjectQuery;
import com.sorark.pms.project.ProjectDtos.ProjectRequest;
import com.sorark.pms.project.ProjectDtos.ProjectResponse;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.user.UserNames;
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
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * プロジェクト（案件）。番号は登録日の年ごとの連番。受注は必ずいずれかのプロジェクトに属し、受注のあるプロジェクトは削除できない。
 *
 * <p>参照先（顧客・部署・責任者）は新しく指定した値だけ検査する（後から取引停止・退職になっても他の項目は保存できるように）。
 */
@Service
@Transactional(readOnly = true)
public class ProjectService {

    private static final Set<String> SORTABLE =
            Set.of("number", "name", "startDate", "endDate", "createdAt", "updatedAt");

    private final ProjectRepository repository;
    private final PartnerRepository partners;
    private final DeptRepository depts;
    private final EmployeeRepository employees;
    private final UserNames userNames;
    private final JdbcClient jdbc;
    private final SalesOrderRepository orders;
    private final RakuSystemProperties system;
    private final Clock clock;

    public ProjectService(
            ProjectRepository repository,
            PartnerRepository partners,
            DeptRepository depts,
            EmployeeRepository employees,
            UserNames userNames,
            JdbcClient jdbc,
            SalesOrderRepository orders,
            RakuSystemProperties system,
            Clock clock) {
        this.repository = repository;
        this.partners = partners;
        this.depts = depts;
        this.employees = employees;
        this.userNames = userNames;
        this.jdbc = jdbc;
        this.orders = orders;
        this.system = system;
        this.clock = clock;
    }

    public PageResult<ProjectResponse> list(ProjectQuery q) {
        var sort = q.sort() == null || q.sort().isBlank() ? "number.desc" : q.sort();
        var page = repository.findAll(spec(q), Pageables.of(q.page(), q.pageSize(), sort, SORTABLE));
        var toResponse = responses(page.getContent());
        return PageResult.of(page, toResponse::apply);
    }

    public ProjectResponse get(UUID id) {
        var project = find(id);
        return responses(List.of(project)).apply(project);
    }

    /** 受注などから参照するとき（存在しなければ入力項目 field のエラー） */
    public Project require(UUID id, String field) {
        return repository
                .findById(id)
                .orElseThrow(
                        () -> ApiException.badRequest("error.projectNotFound").withField(field));
    }

    @Transactional
    public ProjectResponse create(ProjectRequest request) {
        var r = request.normalized();
        validate(r, null);
        var project = repository.save(new Project(nextNumber(), content(r)));
        repository.flush();
        return responses(List.of(project)).apply(project);
    }

    @Transactional
    public ProjectResponse update(UUID id, ProjectRequest request) {
        var r = request.normalized();
        var project = find(id);
        OptimisticLock.check(r.version(), project.getVersion());
        validate(r, project);
        project.update(content(r));
        repository.flush();
        return responses(List.of(project)).apply(project);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var project = find(id);
        OptimisticLock.check(version, project.getVersion());
        if (orders.existsByProjectId(id)) throw ApiException.conflict("error.projectHasOrders");
        // 作業時間・経費精算の明細・発注が指定している（原生 SQL なので、先に保存待ちの変更を反映する）
        repository.flush();
        var used = jdbc.sql("""
                        select exists (select 1 from work_entry where project_id = :id and deleted_at is null)
                            or exists (select 1 from expense_cost_line where project_id = :id)
                            or exists (select 1 from purchase_order where project_id = :id and deleted_at is null)
                        """).param("id", id).query(Boolean.class).single();
        if (used) throw ApiException.conflict("error.projectInUse");
        repository.delete(project);
    }

    // ---------------------------------------------------------------- 検査

    private void validate(ProjectRequest r, Project current) {
        if (r.type() != ProjectType.INTERNAL) {
            if (r.partnerId() == null)
                throw ApiException.badRequest("validation.required").withField("partnerId");
            if (current == null || !r.partnerId().equals(current.getPartnerId())) {
                var partner = partners.findById(r.partnerId())
                        .orElseThrow(() ->
                                ApiException.badRequest("error.partnerNotFound").withField("partnerId"));
                if (!partner.isCustomer())
                    throw ApiException.badRequest("error.partnerNotCustomer").withField("partnerId");
            }
        } else if (current != null && orders.existsByProjectId(current.getId())) {
            // 受注のあるプロジェクトを社内（顧客なし）にはできない
            throw ApiException.badRequest("error.projectInternalHasOrders").withField("type");
        }
        if ((current == null || !r.deptId().equals(current.getDeptId())) && !depts.existsById(r.deptId()))
            throw ApiException.badRequest("error.deptNotFound").withField("deptId");
        if ((current == null || !r.managerId().equals(current.getManagerId())) && !employees.existsById(r.managerId()))
            throw ApiException.badRequest("error.employeeNotFound").withField("managerId");
        if (r.endDate() != null && r.endDate().isBefore(r.startDate()))
            throw ApiException.badRequest("error.orderEndBeforeStart").withField("endDate");
    }

    private static Project.Content content(ProjectRequest r) {
        return new Project.Content(
                r.name(),
                r.type(),
                r.status(),
                r.partnerId(),
                r.deptId(),
                r.managerId(),
                r.startDate(),
                r.endDate(),
                r.note());
    }

    /** P2026-0001 形式：登録日（業務時区）の年ごとの連番（同時登録でも重複しない） */
    private String nextNumber() {
        var year = LocalDate.now(clock.withZone(system.zone())).getYear();
        var no = jdbc.sql("""
                        insert into project_number (year, last_no) values (:year, 1)
                        on conflict (year) do update set last_no = project_number.last_no + 1
                        returning last_no""").param("year", year).query(Integer.class).single();
        return "P%d-%04d".formatted(year, no);
    }

    // ---------------------------------------------------------------- 响应

    /** プロジェクトごとの受注件数（削除済みの受注は数えない） */
    private Map<UUID, Long> orderCounts(Collection<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        var result = new HashMap<UUID, Long>();
        jdbc.sql("""
                        select project_id, count(*) as n from sales_order
                        where project_id in (:ids) and deleted_at is null group by project_id""")
                .param("ids", ids)
                .query((rs, n) -> result.put(rs.getObject("project_id", UUID.class), rs.getLong("n")))
                .list();
        return result;
    }

    private Function<Project, ProjectResponse> responses(Collection<Project> projects) {
        var partnerMap = codeNames(
                partners.findAllById(ids(projects, Project::getPartnerId)),
                Partner::getId,
                p -> new CodeName(p.getCode(), p.getName()));
        var deptMap = codeNames(
                depts.findAllById(ids(projects, Project::getDeptId)),
                d -> d.getId(),
                d -> new CodeName(d.getCode(), d.getName()));
        var managerMap = codeNames(
                employees.findAllById(ids(projects, Project::getManagerId)),
                Employee::getId,
                e -> new CodeName(e.getCode(), e.getName()));
        var counts = orderCounts(projects.stream().map(Project::getId).toList());
        var names = userNames.of(projects);
        return p -> new ProjectResponse(
                p.getId(),
                p.getNumber(),
                p.getName(),
                p.getType(),
                p.getStatus(),
                p.getPartnerId(),
                p.getPartnerId() == null ? null : partnerMap.get(p.getPartnerId()),
                p.getDeptId(),
                deptMap.get(p.getDeptId()),
                p.getManagerId(),
                managerMap.get(p.getManagerId()),
                p.getStartDate(),
                p.getEndDate(),
                counts.getOrDefault(p.getId(), 0L),
                p.getNote(),
                p.getVersion(),
                p.getCreatedAt(),
                names.name(p.getCreatedBy()),
                p.getUpdatedAt(),
                names.name(p.getUpdatedBy()));
    }

    private static Set<UUID> ids(Collection<Project> projects, Function<Project, UUID> f) {
        return projects.stream().map(f).filter(Objects::nonNull).collect(Collectors.toSet());
    }

    private static <T> Map<UUID, CodeName> codeNames(
            List<T> list, Function<T, UUID> id, Function<T, CodeName> codeName) {
        var result = new HashMap<UUID, CodeName>();
        list.forEach(t -> result.put(id.apply(t), codeName.apply(t)));
        return result;
    }

    private Project find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.projectNotFound"));
    }

    private Specification<Project> spec(ProjectQuery q) {
        var specs = new ArrayList<Specification<Project>>();
        if (q.keyword() != null && !q.keyword().isBlank()) {
            var like = "%" + q.keyword().trim().toLowerCase(Locale.ROOT) + "%";
            specs.add((root, query, cb) -> {
                var sub = query.subquery(UUID.class);
                var p = sub.from(Partner.class);
                sub.select(p.get("id"))
                        .where(cb.or(
                                cb.like(cb.lower(p.get("code")), like),
                                cb.like(cb.lower(p.get("name")), like),
                                cb.like(cb.lower(p.get("nameKana")), like),
                                cb.like(cb.lower(p.get("shortName")), like)));
                var managers = query.subquery(UUID.class);
                var e = managers.from(Employee.class);
                managers.select(e.get("id"))
                        .where(cb.or(
                                cb.like(cb.lower(e.get("code")), like),
                                cb.like(cb.lower(e.get("name")), like),
                                cb.like(cb.lower(e.get("nameKana")), like)));
                return cb.or(
                        cb.like(cb.lower(root.get("number")), like),
                        cb.like(cb.lower(root.get("name")), like),
                        root.get("partnerId").in(sub),
                        root.get("managerId").in(managers));
            });
        }
        if (q.type() != null && !q.type().isBlank()) {
            var type = parse(q.type(), ProjectType::from);
            specs.add((root, query, cb) -> cb.equal(root.get("type"), type));
        }
        if (q.status() != null && !q.status().isBlank()) {
            var status = parse(q.status(), ProjectStatus::from);
            specs.add((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        if (q.partnerId() != null) specs.add((root, query, cb) -> cb.equal(root.get("partnerId"), q.partnerId()));
        if (q.deptId() != null) specs.add((root, query, cb) -> cb.equal(root.get("deptId"), q.deptId()));
        if (q.managerId() != null) specs.add((root, query, cb) -> cb.equal(root.get("managerId"), q.managerId()));
        return Specification.allOf(specs);
    }

    private static <E> E parse(String value, Function<String, E> from) {
        try {
            return from.apply(value);
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("error.badRequest");
        }
    }
}
