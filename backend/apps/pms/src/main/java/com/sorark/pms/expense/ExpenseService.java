package com.sorark.pms.expense;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.dept.Dept;
import com.sorark.pms.dept.DeptRepository;
import com.sorark.pms.dept.DeptService;
import com.sorark.pms.employee.Employee;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.employee.EmployeeType;
import com.sorark.pms.expense.ExpenseDtos.ExpenseApproval;
import com.sorark.pms.expense.ExpenseDtos.ExpenseLineRequest;
import com.sorark.pms.expense.ExpenseDtos.ExpenseLineResponse;
import com.sorark.pms.expense.ExpenseDtos.ExpensePayRequest;
import com.sorark.pms.expense.ExpenseDtos.ExpensePayload;
import com.sorark.pms.expense.ExpenseDtos.ExpenseQuery;
import com.sorark.pms.expense.ExpenseDtos.ExpenseRequest;
import com.sorark.pms.expense.ExpenseDtos.ExpenseResponse;
import com.sorark.pms.expense.ExpenseDtos.ExpenseReturnRequest;
import com.sorark.pms.expense.ExpenseDtos.TravelExpenseRequest;
import com.sorark.pms.expense.ExpenseDtos.TravelLineRequest;
import com.sorark.pms.expense.ExpenseDtos.TravelLineResponse;
import com.sorark.pms.order.SalesOrder;
import com.sorark.pms.order.SalesOrderRepository;
import com.sorark.pms.project.Project;
import com.sorark.pms.project.ProjectRepository;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalRef;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
import com.sorark.raku.system.approval.ApprovalService;
import com.sorark.raku.system.approval.ApprovalStatus;
import com.sorark.raku.system.file.FileDtos.FileResponse;
import com.sorark.raku.system.file.FileService;
import com.sorark.raku.system.notification.Notification;
import com.sorark.raku.system.notification.NotificationService;
import com.sorark.raku.system.permission.PermissionHolders;
import com.sorark.raku.system.user.UserNames;
import jakarta.persistence.criteria.Predicate;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 経費精算。社員（正社員・契約社員）が自分の立替経費を入力・申請し、承認者（expense:approve）が承認、経理（expense:pay）が
 * 内容を確認して確定する。閲覧は本人・expense:view・expense:approve・expense:pay。
 * 入力・修正・削除・申請は本人だけ（代理入力なし）、承認中・承認後は変更できない（経理が差し戻すと再び入力できる）。
 */
@Service
@Transactional(readOnly = true)
public class ExpenseService {

    /** 承認されたとき経理（expense:pay）への通知 */
    static final String APPROVED = "expense.approved";
    /** 経理が差し戻したとき本人への通知 */
    static final String RETURNED = "expense.returned";
    /** 支払を登録したとき本人への通知 */
    static final String PAID = "expense.paid";

    private static final Set<String> SORTABLE = Set.of("number", "totalAmount", "paidOn", "updatedAt", "createdAt");
    private static final Set<EmployeeType> ELIGIBLE = Set.of(EmployeeType.REGULAR, EmployeeType.CONTRACT);

    private final ExpenseClaimRepository repository;
    private final EmployeeRepository employees;
    private final DeptRepository depts;
    private final DeptService deptService;
    private final SalesOrderRepository orders;
    private final ProjectRepository projects;
    private final ApprovalService approvals;
    private final NotificationService notifications;
    private final PermissionHolders holders;
    private final FileService files;
    private final UserNames userNames;
    private final Currencies currencies;
    private final JdbcClient jdbc;
    private final RakuSystemProperties system;
    private final TravelRuleService travelRules;
    private final Clock clock;

    /** ApprovalService は承認申請の handler（→ ExpenseService）を持つので、循環しないよう遅延取得する */
    public ExpenseService(
            ExpenseClaimRepository repository,
            EmployeeRepository employees,
            DeptRepository depts,
            DeptService deptService,
            SalesOrderRepository orders,
            ProjectRepository projects,
            @Lazy ApprovalService approvals,
            NotificationService notifications,
            PermissionHolders holders,
            FileService files,
            UserNames userNames,
            Currencies currencies,
            JdbcClient jdbc,
            RakuSystemProperties system,
            TravelRuleService travelRules,
            Clock clock) {
        this.repository = repository;
        this.employees = employees;
        this.depts = depts;
        this.deptService = deptService;
        this.orders = orders;
        this.projects = projects;
        this.approvals = approvals;
        this.notifications = notifications;
        this.holders = holders;
        this.files = files;
        this.userNames = userNames;
        this.currencies = currencies;
        this.jdbc = jdbc;
        this.system = system;
        this.travelRules = travelRules;
        this.clock = clock;
    }

    // ---------------------------------------------------------------- 参照

    /**
     * 一覧。参照権限がない人（または mine=true）は自分の分だけ。状態の「承認中・差し戻し・未申請」は入力中の申請から
     * 承認の進行状況で分ける（入力中の申請は少ないので、その分だけ ID を読んで絞り込む）
     */
    public PageResult<ExpenseResponse> list(ExpenseQuery q) {
        var pageable = Pageables.of(q.page(), q.pageSize(), q.sort(), SORTABLE);
        if (pageable.getSort().isUnsorted())
            pageable = org.springframework.data.domain.PageRequest.of(
                    pageable.getPageNumber(), pageable.getPageSize(), Sort.by(Sort.Direction.DESC, "updatedAt"));
        ExpenseState state = null;
        if (q.status() != null && !q.status().isBlank()) {
            try {
                state = ExpenseState.from(q.status());
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("error.badRequest");
            }
        }
        var spec = spec(q, state);
        if (state == null
                || state == ExpenseState.APPROVED
                || state == ExpenseState.CONFIRMED
                || state == ExpenseState.PAID) {
            var page = repository.findAll(spec, pageable);
            return PageResult.of(page, responses(page.getContent()));
        }
        // 未申請・承認中・差し戻し：入力中の申請を承認の状態で絞り込んでからページに分ける
        var wanted = state;
        var open = repository.findAll(spec, pageable.getSort());
        var active = activeApprovals(open);
        var filtered = open.stream()
                .filter(c -> state(c, active.get(c.getId())) == wanted)
                .toList();
        var from = (int) Math.min(pageable.getOffset(), filtered.size());
        var content = filtered.subList(from, Math.min(from + pageable.getPageSize(), filtered.size()));
        return PageResult.of(new PageImpl<>(content, pageable, filtered.size()), responses(content));
    }

    public ExpenseResponse get(UUID id) {
        var claim = find(id);
        checkView(claim);
        return responses(List.of(claim)).apply(claim);
    }

    // ---------------------------------------------------------------- 入力（本人）

    @Transactional
    public ExpenseResponse create(ExpenseRequest r) {
        var employee = me();
        if (!ELIGIBLE.contains(employee.getType())) throw ApiException.badRequest("error.expenseNotEligible");
        var claim = new ExpenseClaim(nextNumber(ExpenseKind.EXPENSE), employee.getId());
        write(claim, r);
        repository.saveAndFlush(claim);
        return responses(List.of(claim)).apply(claim);
    }

    /** 本人の確認をせずに作る（演示数据用）。ID を返す */
    @Transactional
    public UUID createDirectly(UUID employeeId, ExpenseRequest r) {
        var claim = new ExpenseClaim(nextNumber(ExpenseKind.EXPENSE), employeeId);
        write(claim, r);
        repository.saveAndFlush(claim);
        return claim.getId();
    }

    @Transactional
    public ExpenseResponse update(UUID id, ExpenseRequest r) {
        var claim = find(id);
        checkOwner(claim);
        if (claim.getKind() != ExpenseKind.EXPENSE) throw ApiException.badRequest("error.badRequest");
        OptimisticLock.check(r.version(), claim.getVersion());
        checkEditable(claim);
        write(claim, r);
        repository.flush();
        return responses(List.of(claim)).apply(claim);
    }

    @Transactional
    public void delete(UUID id, long version) {
        var claim = find(id);
        checkOwner(claim);
        OptimisticLock.check(version, claim.getVersion());
        checkEditable(claim);
        repository.delete(claim);
    }

    private void write(ExpenseClaim claim, ExpenseRequest r) {
        var currency = currencies.resolve(r.currency());
        var lines = new ArrayList<ExpenseLine>();
        var total = BigDecimal.ZERO;
        var refs = references(r.lines().stream()
                .map(l -> new LineRef(l.orderId(), l.projectId()))
                .toList());
        for (int i = 0; i < r.lines().size(); i++) {
            var l = r.lines().get(i);
            var field = "lines[" + i + "].";
            // 交通費・宿泊費は旅費交通費精算で申請する（既存のデータは表示だけ）
            if (l.category() == ExpenseCategory.TRANSPORT || l.category() == ExpenseCategory.LODGING)
                throw ApiException.badRequest("error.expenseCategoryTravel").withField(field + "category");
            try {
                Money.requireScale(l.amount(), currency);
            } catch (ApiException e) {
                throw e.withField(field + "amount");
            }
            var projectId = refs.projectId(l.orderId(), l.projectId(), field);
            lines.add(line(l, projectId));
            total = total.add(l.amount());
        }
        lines.sort(Comparator.comparing(ExpenseLine::expenseDate));
        checkFiles(claim, r.files());
        claim.update(
                r.title().strip(),
                currency,
                blank(r.note()),
                lines,
                total,
                r.files().stream().distinct().toList());
    }

    private static ExpenseLine line(ExpenseLineRequest l, UUID projectId) {
        return new ExpenseLine(
                l.expenseDate(),
                l.category(),
                l.description().strip(),
                blank(l.payee()),
                l.amount(),
                blank(l.note()),
                l.orderId(),
                projectId);
    }

    // ---------------------------------------------------------------- 旅費交通費（本人）

    @Transactional
    public ExpenseResponse createTravel(TravelExpenseRequest r) {
        var employee = me();
        if (!ELIGIBLE.contains(employee.getType())) throw ApiException.badRequest("error.expenseNotEligible");
        var claim = newTravel(employee.getId(), r);
        return responses(List.of(claim)).apply(claim);
    }

    /** 本人の確認をせずに作る（演示数据用）。ID を返す */
    @Transactional
    public UUID createTravelDirectly(UUID employeeId, TravelExpenseRequest r) {
        return newTravel(employeeId, r).getId();
    }

    private ExpenseClaim newTravel(UUID employeeId, TravelExpenseRequest r) {
        var month = YearMonth.parse(r.month());
        var exists = jdbc.sql("""
                        select exists(select 1 from expense_claim where kind = 'TRAVEL' and employee_id = :employeeId
                                      and target_month = :month and deleted_at is null)""")
                .param("employeeId", employeeId)
                .param("month", month.atDay(1))
                .query(Boolean.class)
                .single();
        if (exists) throw ApiException.conflict("error.travelMonthExists").withField("month");
        var claim = ExpenseClaim.travel(nextNumber(ExpenseKind.TRAVEL), employeeId, month.atDay(1));
        writeTravel(claim, r);
        repository.saveAndFlush(claim);
        return claim;
    }

    @Transactional
    public ExpenseResponse updateTravel(UUID id, TravelExpenseRequest r) {
        var claim = find(id);
        checkOwner(claim);
        if (claim.getKind() != ExpenseKind.TRAVEL) throw ApiException.badRequest("error.badRequest");
        OptimisticLock.check(r.version(), claim.getVersion());
        checkEditable(claim);
        if (!YearMonth.parse(r.month()).atDay(1).equals(claim.getTargetMonth()))
            throw ApiException.badRequest("error.travelMonthFixed").withField("month");
        writeTravel(claim, r);
        repository.flush();
        return responses(List.of(claim)).apply(claim);
    }

    /**
     * 旅費交通費の明細を検査して金額を計算する：利用日は対象月内、交通費は交通手段・出発・到着・運賃が必須で 運賃 ×（往復なら 2）、
     * 宿泊費は金額が必須、日当は利用日に適用される旅費規程の定額（規程がない・空なら申請できない）で 1 日 1 件
     */
    private void writeTravel(ExpenseClaim claim, TravelExpenseRequest r) {
        var currency = currencies.defaultCurrency();
        var month =
                claim.getTargetMonth() == null ? YearMonth.parse(r.month()) : YearMonth.from(claim.getTargetMonth());
        var rules = travelRules.rulesDesc();
        var refs = references(r.lines().stream()
                .map(l -> new LineRef(l.orderId(), l.projectId()))
                .toList());
        var lines = new ArrayList<TravelLine>();
        var total = BigDecimal.ZERO;
        var perDiemDays = new HashSet<LocalDate>();
        for (int i = 0; i < r.lines().size(); i++) {
            var l = r.lines().get(i);
            var field = "lines[" + i + "].";
            if (!YearMonth.from(l.lineDate()).equals(month))
                throw ApiException.badRequest("error.travelLineMonth").withField(field + "lineDate");
            var projectId = refs.projectId(l.orderId(), l.projectId(), field);
            BigDecimal unit;
            BigDecimal amount;
            switch (l.type()) {
                case TRANSPORT -> {
                    if (l.transport() == null) throw required(field + "transport");
                    if (blank(l.fromPlace()) == null) throw required(field + "fromPlace");
                    if (blank(l.toPlace()) == null) throw required(field + "toPlace");
                    unit = requiredAmount(l, currency, field);
                    amount = Boolean.TRUE.equals(l.roundTrip()) ? unit.multiply(BigDecimal.TWO) : unit;
                }
                case LODGING -> {
                    unit = requiredAmount(l, currency, field);
                    amount = unit;
                }
                default -> {
                    if (!perDiemDays.add(l.lineDate()))
                        throw ApiException.badRequest("error.perDiemDuplicate").withField(field + "type");
                    var rule = travelRules.ruleOn(rules, l.lineDate()).orElse(null);
                    unit = rule == null
                            ? null
                            : l.type() == TravelLineType.PER_DIEM_DAY ? rule.getPerDiemDay() : rule.getPerDiemStay();
                    if (unit == null)
                        throw ApiException.badRequest("error.perDiemNotSet").withField(field + "type");
                    amount = unit;
                }
            }
            var transport = l.type() == TravelLineType.TRANSPORT;
            lines.add(new TravelLine(
                    l.lineDate(),
                    l.type(),
                    transport ? l.transport() : null,
                    transport ? blank(l.fromPlace()) : null,
                    transport ? blank(l.toPlace()) : null,
                    transport && Boolean.TRUE.equals(l.roundTrip()),
                    unit,
                    amount,
                    l.purpose().strip(),
                    blank(l.note()),
                    l.orderId(),
                    projectId));
            total = total.add(amount);
        }
        lines.sort(Comparator.comparing(TravelLine::lineDate));
        checkFiles(claim, r.files());
        claim.updateTravel(
                "旅費交通費 " + month,
                currency,
                blank(r.note()),
                lines,
                total,
                r.files().stream().distinct().toList());
    }

    private static BigDecimal requiredAmount(TravelLineRequest l, java.util.Currency currency, String field) {
        if (l.amount() == null) throw required(field + "amount");
        try {
            Money.requireScale(l.amount(), currency);
        } catch (ApiException e) {
            throw e.withField(field + "amount");
        }
        return l.amount();
    }

    private static ApiException required(String field) {
        return ApiException.badRequest("validation.required").withField(field);
    }

    private record LineRef(UUID orderId, UUID projectId) {}

    /** 明細の受注・プロジェクトの検査（受注を指定した明細は受注のプロジェクト） */
    private final class References {
        private final Map<UUID, SalesOrder> orderMap;
        private final Set<UUID> projectIds;

        References(Map<UUID, SalesOrder> orderMap, Set<UUID> projectIds) {
            this.orderMap = orderMap;
            this.projectIds = projectIds;
        }

        UUID projectId(UUID orderId, UUID projectId, String field) {
            if (orderId != null) {
                var order = orderMap.get(orderId);
                if (order == null)
                    throw ApiException.badRequest("error.orderNotFound").withField(field + "orderId");
                if (projectId != null && !projectId.equals(order.getProjectId()))
                    throw ApiException.badRequest("error.expenseOrderProject").withField(field + "projectId");
                return order.getProjectId();
            }
            if (projectId != null && !projectIds.contains(projectId))
                throw ApiException.badRequest("error.projectNotFound").withField(field + "projectId");
            return projectId;
        }
    }

    private References references(List<LineRef> refs) {
        var orderMap = orders
                .findAllById(refs.stream()
                        .map(LineRef::orderId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(SalesOrder::getId, o -> o));
        var projectIds = projects
                .findAllById(refs.stream()
                        .map(LineRef::projectId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet()))
                .stream()
                .map(Project::getId)
                .collect(Collectors.toSet());
        return new References(orderMap, projectIds);
    }

    /** 添付：新しく追加したファイルは閲覧できるものだけ */
    private void checkFiles(ExpenseClaim claim, List<UUID> requested) {
        var known = Set.copyOf(claim.getFileIds());
        var added = requested.stream().filter(f -> !known.contains(f)).toList();
        if (!added.isEmpty()
                && files.list(added, SecurityContextHolder.getContext().getAuthentication())
                                .size()
                        != added.size())
            throw ApiException.badRequest("error.fileNotFound").withField("files");
    }

    /** 画面のパス（通知のリンク） */
    private static String link(ExpenseClaim c) {
        return (c.getKind() == ExpenseKind.TRAVEL ? "/travel-expenses/" : "/expenses/") + c.getId();
    }

    // ---------------------------------------------------------------- 申請・承認

    /** 承認申請（本人） */
    @Transactional
    public ApprovalResponse submit(UUID id, long version) {
        var claim = find(id);
        checkOwner(claim);
        return approvals.submit(ExpenseClaimApproval.TYPE, new ExpensePayload(id, version));
    }

    /** 差し戻し後の再申請：修正後の最新の内容で申請し直す */
    @Transactional
    public ApprovalResponse resubmit(UUID approvalId, long version) {
        var current = approvals.payload(approvalId, ExpensePayload.class);
        var claim = find(current.claimId());
        checkOwner(claim);
        return approvals.resubmit(approvalId, version, new ExpensePayload(claim.getId(), claim.getVersion()));
    }

    /** 申請・再申請時の検査：申請時の版本号で、入力中であること */
    void checkSubmittable(ExpensePayload p) {
        var claim = find(p.claimId());
        OptimisticLock.check(p.version(), claim.getVersion());
        if (claim.getStatus() != ExpenseClaim.Status.OPEN) throw ApiException.conflict("error.expenseNotOpen");
    }

    /** 申請一覧の概要：番号 氏名 件名 合計 */
    String summary(ExpensePayload p) {
        var claim = find(p.claimId());
        var employee = employees.findById(claim.getEmployeeId()).orElse(null);
        return claim.getNumber() + " " + (employee == null ? "" : employee.getName()) + " " + claim.getTitle() + " "
                + claim.getCurrency().getCurrencyCode() + " "
                + Money.scaled(claim.getTotalAmount(), claim.getCurrency()).toPlainString();
    }

    /** 承認されたとき：申請後に変更されていたら承認しない。経理に確認を依頼する */
    void approved(ExpensePayload p, UUID approverId) {
        var claim = repository
                .findById(p.claimId())
                .orElseThrow(() -> ApiException.conflict("error.approvalTargetChanged"));
        if (claim.getVersion() != p.version() || claim.getStatus() != ExpenseClaim.Status.OPEN)
            throw ApiException.conflict("error.approvalTargetChanged");
        claim.approve(clock.instant(), approverId);
        var applicant = employees.findById(claim.getEmployeeId()).orElse(null);
        notifications.notify(
                holders.recipients(PmsPermissions.EXPENSE_PAY, List.of()),
                Notification.of(
                                APPROVED,
                                claim.getNumber(),
                                applicant == null ? "" : applicant.getName(),
                                claim.getTitle())
                        .link(link(claim)));
    }

    /** 承認を経ずに承認済み・確認済みにする（演示数据用） */
    @Transactional
    public void approveDirectly(UUID id, UUID approverId, boolean confirm) {
        var claim = find(id);
        claim.approve(clock.instant(), approverId);
        if (confirm) claim.confirm(clock.instant(), null);
        repository.flush();
    }

    // ---------------------------------------------------------------- 経理

    /** 経理の確認：承認済みの内容を確認して確定する */
    @Transactional
    public ExpenseResponse confirm(UUID id, long version) {
        var claim = find(id);
        OptimisticLock.check(version, claim.getVersion());
        if (claim.getStatus() != ExpenseClaim.Status.APPROVED) throw ApiException.conflict("error.expenseNotApproved");
        claim.confirm(clock.instant(), currentUserId());
        repository.flush();
        return responses(List.of(claim)).apply(claim);
    }

    /** 経理の差し戻し：承認済み（確認前）を入力中に戻し、理由を本人に通知する。本人が修正して承認からやり直す */
    @Transactional
    public ExpenseResponse returnToApplicant(UUID id, ExpenseReturnRequest r) {
        var claim = find(id);
        OptimisticLock.check(r.version(), claim.getVersion());
        if (claim.getStatus() != ExpenseClaim.Status.APPROVED) throw ApiException.conflict("error.expenseNotApproved");
        claim.reopen();
        repository.flush();
        var employee = employees.findById(claim.getEmployeeId()).orElse(null);
        if (employee != null && employee.getUserId() != null)
            notifications.notify(
                    List.of(employee.getUserId()),
                    Notification.of(
                                    RETURNED,
                                    claim.getNumber(),
                                    claim.getTitle(),
                                    r.reason().strip())
                            .link(link(claim)));
        return responses(List.of(claim)).apply(claim);
    }

    // ---------------------------------------------------------------- 支払（経理）

    /**
     * 支払の登録：経理確認済みの経費をまとめて支払済みにし、本人に支払日を通知する。全銀データは支払日ごとに出力する
     */
    @Transactional
    public int pay(ExpensePayRequest r) {
        var ids = r.ids().stream().distinct().toList();
        var claims = repository.findAllById(ids);
        if (claims.size() != ids.size()) throw ApiException.notFound("error.expenseNotFound");
        if (claims.stream().anyMatch(c -> c.getStatus() != ExpenseClaim.Status.CONFIRMED))
            throw ApiException.conflict("error.expenseNotConfirmed");
        var by = currentUserId();
        var at = clock.instant();
        for (var c : claims) c.pay(r.paidOn(), at, by);
        repository.flush();
        var employeeMap =
                employees
                        .findAllById(
                                claims.stream().map(ExpenseClaim::getEmployeeId).collect(Collectors.toSet()))
                        .stream()
                        .collect(Collectors.toMap(Employee::getId, e -> e));
        for (var c : claims) {
            var e = employeeMap.get(c.getEmployeeId());
            if (e == null || e.getUserId() == null) continue;
            notifications.notify(
                    List.of(e.getUserId()),
                    Notification.of(
                                    PAID,
                                    c.getNumber(),
                                    c.getTitle(),
                                    r.paidOn().toString())
                            .link(link(c)));
        }
        return claims.size();
    }

    /** 支払の取消：支払済みを経理確認済みに戻す（全銀データを出し直すとき） */
    @Transactional
    public ExpenseResponse cancelPayment(UUID id, long version) {
        var claim = find(id);
        OptimisticLock.check(version, claim.getVersion());
        if (claim.getStatus() != ExpenseClaim.Status.PAID) throw ApiException.conflict("error.expenseNotPaid");
        claim.cancelPayment();
        repository.flush();
        return responses(List.of(claim)).apply(claim);
    }

    /** 全銀データの対象：支払済みの経費（同じ支払日）。見つからない ID は 404 */
    public List<ExpenseClaim> paidClaims(List<UUID> ids) {
        var distinct = ids.stream().distinct().toList();
        var claims = repository.findAllById(distinct);
        if (claims.size() != distinct.size()) throw ApiException.notFound("error.expenseNotFound");
        if (claims.stream().anyMatch(c -> c.getStatus() != ExpenseClaim.Status.PAID))
            throw ApiException.badRequest("error.expenseNotPaid");
        return claims;
    }

    // ---------------------------------------------------------------- 响应

    private Function<ExpenseClaim, ExpenseResponse> responses(Collection<ExpenseClaim> claims) {
        var employeeMap =
                employees
                        .findAllById(
                                claims.stream().map(ExpenseClaim::getEmployeeId).collect(Collectors.toSet()))
                        .stream()
                        .collect(Collectors.toMap(Employee::getId, e -> e));
        var deptMap = depts
                .findAllById(employeeMap.values().stream()
                        .map(Employee::getDeptId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(Dept::getId, Dept::getName));
        var fileIds = claims.stream().flatMap(c -> c.getFileIds().stream()).collect(Collectors.toSet());
        var fileMap = fileIds.isEmpty()
                ? Map.<UUID, FileResponse>of()
                : files
                        .list(
                                List.copyOf(fileIds),
                                SecurityContextHolder.getContext().getAuthentication())
                        .stream()
                        .collect(Collectors.toMap(FileResponse::id, f -> f));
        var orderMap = orders
                .findAllById(claims.stream()
                        .flatMap(ExpenseService::refs)
                        .map(LineRef::orderId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(SalesOrder::getId, o -> o));
        var projectMap = projects
                .findAllById(claims.stream()
                        .flatMap(ExpenseService::refs)
                        .map(LineRef::projectId)
                        .filter(Objects::nonNull)
                        .collect(Collectors.toSet()))
                .stream()
                .collect(Collectors.toMap(Project::getId, p -> p));
        var userIds = new HashSet<UUID>();
        for (var c : claims) {
            userIds.add(c.getCreatedBy());
            userIds.add(c.getUpdatedBy());
            userIds.add(c.getApprovedBy());
            userIds.add(c.getConfirmedBy());
            userIds.add(c.getPaidBy());
        }
        userIds.remove(null);
        var names = userNames.ofIds(userIds);
        var active = activeApprovals(claims);
        var me = currentUserIdOrNull();
        var canPay = permitted(PmsPermissions.EXPENSE_PAY);
        var rules = claims.stream().anyMatch(c -> c.getKind() == ExpenseKind.TRAVEL)
                ? travelRules.rulesDesc()
                : List.<TravelRule>of();
        return c -> {
            var e = employeeMap.get(c.getEmployeeId());
            var currency = c.getCurrency();
            var ref = active.get(c.getId());
            var state = state(c, ref);
            var own = e != null && e.getUserId() != null && e.getUserId().equals(me);
            var lines = c.getLines();
            var travel = c.getTravelLines();
            var dates = c.getKind() == ExpenseKind.TRAVEL
                    ? travel.stream().map(TravelLine::lineDate).toList()
                    : lines.stream().map(ExpenseLine::expenseDate).toList();
            return new ExpenseResponse(
                    c.getId(),
                    c.getVersion(),
                    c.getNumber(),
                    c.getEmployeeId(),
                    e == null ? "" : e.getCode(),
                    e == null ? "" : e.getName(),
                    e == null || e.getDeptId() == null ? null : deptMap.get(e.getDeptId()),
                    c.getKind(),
                    c.getTargetMonth() == null
                            ? null
                            : YearMonth.from(c.getTargetMonth()).toString(),
                    c.getTitle(),
                    currency,
                    Money.scaled(c.getTotalAmount(), currency),
                    state,
                    ref == null ? null : new ExpenseApproval(ref.id(), state, ref.version()),
                    c.getNote(),
                    lines.stream()
                            .map(l -> new ExpenseLineResponse(
                                    l.expenseDate(),
                                    l.category(),
                                    l.description(),
                                    l.payee(),
                                    Money.scaled(l.amount(), currency),
                                    l.note(),
                                    l.orderId(),
                                    orderOf(orderMap, l.orderId(), SalesOrder::getNumber),
                                    orderOf(orderMap, l.orderId(), SalesOrder::getTitle),
                                    l.projectId(),
                                    projectOf(projectMap, l.projectId(), Project::getNumber),
                                    projectOf(projectMap, l.projectId(), Project::getName)))
                            .toList(),
                    travel.stream()
                            .map(l -> new TravelLineResponse(
                                    l.lineDate(),
                                    l.type(),
                                    l.transport(),
                                    l.fromPlace(),
                                    l.toPlace(),
                                    l.roundTrip(),
                                    Money.scaled(l.unitAmount(), currency),
                                    Money.scaled(l.amount(), currency),
                                    l.purpose(),
                                    l.note(),
                                    l.orderId(),
                                    orderOf(orderMap, l.orderId(), SalesOrder::getNumber),
                                    orderOf(orderMap, l.orderId(), SalesOrder::getTitle),
                                    l.projectId(),
                                    projectOf(projectMap, l.projectId(), Project::getNumber),
                                    projectOf(projectMap, l.projectId(), Project::getName),
                                    overLimit(rules, l)))
                            .toList(),
                    c.getFileIds().stream()
                            .map(fileMap::get)
                            .filter(Objects::nonNull)
                            .toList(),
                    dates.stream().min(Comparator.naturalOrder()).orElse(null),
                    dates.stream().max(Comparator.naturalOrder()).orElse(null),
                    own && (state == ExpenseState.OPEN || state == ExpenseState.RETURNED),
                    canPay && state == ExpenseState.APPROVED,
                    c.getPaidOn(),
                    c.getApprovedAt(),
                    names.name(c.getApprovedBy()),
                    c.getConfirmedAt(),
                    names.name(c.getConfirmedBy()),
                    c.getPaidAt(),
                    names.name(c.getPaidBy()),
                    c.getCreatedAt(),
                    names.name(c.getCreatedBy()),
                    c.getUpdatedAt(),
                    names.name(c.getUpdatedBy()));
        };
    }

    private static java.util.stream.Stream<LineRef> refs(ExpenseClaim c) {
        return java.util.stream.Stream.concat(
                c.getLines().stream().map(l -> new LineRef(l.orderId(), l.projectId())),
                c.getTravelLines().stream().map(l -> new LineRef(l.orderId(), l.projectId())));
    }

    /** 宿泊費が利用日の旅費規程の上限を超えているか */
    private boolean overLimit(List<TravelRule> rules, TravelLine l) {
        if (l.type() != TravelLineType.LODGING) return false;
        var limit = travelRules
                .ruleOn(rules, l.lineDate())
                .map(TravelRule::getLodgingLimit)
                .orElse(null);
        return limit != null && l.amount().compareTo(limit) > 0;
    }

    private static String orderOf(Map<UUID, SalesOrder> orderMap, UUID orderId, Function<SalesOrder, String> value) {
        var o = orderId == null ? null : orderMap.get(orderId);
        return o == null ? null : value.apply(o);
    }

    private static String projectOf(Map<UUID, Project> projectMap, UUID id, Function<Project, String> value) {
        var p = id == null ? null : projectMap.get(id);
        return p == null ? null : value.apply(p);
    }

    private Map<UUID, ApprovalRef> activeApprovals(Collection<ExpenseClaim> claims) {
        var open = claims.stream()
                .filter(c -> c.getStatus() == ExpenseClaim.Status.OPEN)
                .map(ExpenseClaim::getId)
                .toList();
        if (open.isEmpty()) return Map.of();
        var refs = approvals.active(
                ExpenseClaimApproval.TYPE,
                open.stream().map(ExpenseClaimApproval::subjectKey).toList());
        var map = new HashMap<UUID, ApprovalRef>();
        for (var id : open) {
            var ref = refs.get(ExpenseClaimApproval.subjectKey(id));
            if (ref != null) map.put(id, ref);
        }
        return map;
    }

    private static ExpenseState state(ExpenseClaim c, ApprovalRef approval) {
        return switch (c.getStatus()) {
            case PAID -> ExpenseState.PAID;
            case CONFIRMED -> ExpenseState.CONFIRMED;
            case APPROVED -> ExpenseState.APPROVED;
            case OPEN ->
                approval == null
                        ? ExpenseState.OPEN
                        : approval.status() == ApprovalStatus.RETURNED ? ExpenseState.RETURNED : ExpenseState.PENDING;
        };
    }

    private Specification<ExpenseClaim> spec(ExpenseQuery q, ExpenseState state) {
        var all = canViewAll() && !Boolean.TRUE.equals(q.mine());
        UUID mine = all ? null : myEmployeeIdOrNull();
        var deptEmployees = q.deptId() == null
                ? null
                : employees.findAll().stream()
                        .filter(e -> e.getDeptId() != null
                                && deptService.selfAndDescendants(q.deptId()).contains(e.getDeptId()))
                        .map(Employee::getId)
                        .toList();
        ExpenseKind kind;
        try {
            kind = q.kind() == null || q.kind().isBlank() ? null : ExpenseKind.from(q.kind());
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("error.badRequest");
        }
        return (root, query, cb) -> {
            var ps = new ArrayList<Predicate>();
            if (!all) {
                if (mine == null) return cb.disjunction();
                ps.add(cb.equal(root.get("employeeId"), mine));
            }
            if (q.employeeId() != null) ps.add(cb.equal(root.get("employeeId"), q.employeeId()));
            if (q.paidOn() != null) ps.add(cb.equal(root.get("paidOn"), q.paidOn()));
            if (kind != null) ps.add(cb.equal(root.get("kind"), kind));
            if (deptEmployees != null) {
                if (deptEmployees.isEmpty()) return cb.disjunction();
                ps.add(root.get("employeeId").in(deptEmployees));
            }
            if (q.keyword() != null && !q.keyword().isBlank()) {
                var kw = "%" + q.keyword().strip().toLowerCase() + "%";
                ps.add(cb.or(cb.like(cb.lower(root.get("number")), kw), cb.like(cb.lower(root.get("title")), kw)));
            }
            if (state != null) {
                var status = switch (state) {
                    case PAID -> ExpenseClaim.Status.PAID;
                    case CONFIRMED -> ExpenseClaim.Status.CONFIRMED;
                    case APPROVED -> ExpenseClaim.Status.APPROVED;
                    default -> ExpenseClaim.Status.OPEN;
                };
                ps.add(cb.equal(root.get("status"), status));
            }
            return cb.and(ps.toArray(Predicate[]::new));
        };
    }

    // ---------------------------------------------------------------- 権限・共通

    private void checkView(ExpenseClaim c) {
        if (!isOwner(c) && !canViewAll()) throw forbidden();
    }

    private void checkOwner(ExpenseClaim c) {
        if (!isOwner(c)) throw forbidden();
    }

    private void checkEditable(ExpenseClaim c) {
        if (c.getStatus() != ExpenseClaim.Status.OPEN) throw ApiException.conflict("error.expenseNotOpen");
        var approval = activeApprovals(List.of(c)).get(c.getId());
        if (approval != null && approval.status() == ApprovalStatus.PENDING)
            throw ApiException.conflict("error.expensePending");
    }

    private boolean isOwner(ExpenseClaim c) {
        var me = myEmployeeIdOrNull();
        return me != null && me.equals(c.getEmployeeId());
    }

    private static boolean canViewAll() {
        return permitted(PmsPermissions.EXPENSE_VIEW)
                || permitted(PmsPermissions.EXPENSE_APPROVE)
                || permitted(PmsPermissions.EXPENSE_PAY);
    }

    private static boolean permitted(String permission) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null
                && auth.getAuthorities().stream()
                        .anyMatch(a -> permission.equals(a.getAuthority()) || "*".equals(a.getAuthority()));
    }

    private Employee me() {
        var userId = currentUserId();
        return employees.findByUserId(userId).orElseThrow(() -> ApiException.badRequest("error.expenseNotEligible"));
    }

    private UUID myEmployeeIdOrNull() {
        var userId = currentUserIdOrNull();
        if (userId == null) return null;
        return employees.findByUserId(userId).map(Employee::getId).orElse(null);
    }

    private static ApiException forbidden() {
        return new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
    }

    private static UUID currentUserIdOrNull() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) return null;
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static UUID currentUserId() {
        var id = currentUserIdOrNull();
        if (id == null) throw new ApiException(HttpStatus.UNAUTHORIZED, "error.unauthorized");
        return id;
    }

    private ExpenseClaim find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.expenseNotFound"));
    }

    /** K2026-0001（経費）/ T2026-0001（旅費交通費）形式：登録日（業務時区）の年ごとの連番（同時登録でも重複しない） */
    private String nextNumber(ExpenseKind kind) {
        var year = LocalDate.now(clock.withZone(system.zone())).getYear();
        var table = kind == ExpenseKind.TRAVEL ? "travel_claim_number" : "expense_claim_number";
        var no = jdbc.sql("insert into " + table + " (year, last_no) values (:year, 1)"
                        + " on conflict (year) do update set last_no = " + table + ".last_no + 1"
                        + " returning last_no")
                .param("year", year)
                .query(Integer.class)
                .single();
        return "%s%d-%04d".formatted(kind == ExpenseKind.TRAVEL ? "T" : "K", year, no);
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
