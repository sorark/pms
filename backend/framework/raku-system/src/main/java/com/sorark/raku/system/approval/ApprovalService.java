package com.sorark.raku.system.approval;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.system.approval.ApprovalDtos.ActionResponse;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalDetail;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalQuery;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalRef;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalTypeResponse;
import com.sorark.raku.system.approval.ApprovalDtos.StepResponse;
import com.sorark.raku.system.notification.Notification;
import com.sorark.raku.system.notification.NotificationService;
import com.sorark.raku.system.permission.PermissionHolders;
import com.sorark.raku.system.permission.SystemPermissions;
import com.sorark.raku.system.user.UserNames;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * 承认（申请 → 多级承认）。申请种类由 {@link ApprovalHandler} Bean 定义。
 *
 * <ul>
 *   <li>提交、再申请由业务系统的接口调用 {@link #submit}、{@link #resubmit}（申请表单因种类而异，参数有类型）
 *   <li>承认、差し戻し、却下、取下げ与一览、详细由框架的 {@code /api/approvals} 提供
 *   <li>通知（顶栏铃铛 + 邮件）：提交・再申请・轮到下一步 → 该步的承认人；最终承认・差し戻し・却下 → 申请人；
 *       取下げ → 这一回已处理的人与正轮到的承认人
 *   <li>由权限决定的步骤，通知发给明确拥有该权限的人；没有时发给超级管理员（* 权限）
 * </ul>
 */
@Service
@Transactional(readOnly = true)
public class ApprovalService {

    /** 文案 key 前缀：申请种类名 approval.type.&lt;type&gt; */
    public static final String TYPE_KEY_PREFIX = "approval.type.";

    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 100;
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};
    private static final String SELECT = """
            select r.id, r.type, r.summary, r.subject_key, r.applicant_id, r.payload, r.snapshot, r.status, r.round,
                   r.current_step, r.submitted_at, r.completed_at, r.updated_at, r.version, u.name as applicant_name,
                   (select s.name_key from sys.approval_step s
                     where s.request_id = r.id and s.round = r.round and s.step_no = r.current_step) as step_name_key
              from sys.approval_request r
              join sys.app_user u on u.id = r.applicant_id
            """;

    private final JdbcClient jdbc;
    private final Map<String, ApprovalHandler<?>> handlers;
    private final NotificationService notifications;
    private final UserNames userNames;
    private final MessageSource messages;
    private final JsonMapper json;
    private final PermissionHolders holders;

    ApprovalService(
            JdbcClient jdbc,
            List<ApprovalHandler<?>> handlers,
            NotificationService notifications,
            UserNames userNames,
            MessageSource messages,
            JsonMapper json,
            PermissionHolders holders) {
        this.jdbc = jdbc;
        this.holders = holders;
        this.handlers = handlers.stream()
                .collect(Collectors.toMap(ApprovalHandler::type, Function.identity(), (a, b) -> {
                    throw new IllegalStateException("duplicate approval type: " + a.type());
                }));
        this.notifications = notifications;
        this.userNames = userNames;
        this.messages = messages;
        this.json = json;
    }

    // ---------------------------------------------------------------- 提交

    /**
     * 提交申请（业务系统的申请接口中调用）。
     *
     * @param payload {@link ApprovalHandler#payloadType()} 的实例
     * @return 新建的申请
     */
    @Transactional
    public ApprovalResponse submit(String type, Object payload) {
        var handler = handler(type);
        var applicant = currentApplicant();
        var p = cast(handler, payload);
        handler.validate(p, applicant);
        var subjectKey = handler.subjectKey(p, applicant);
        requireNoActive(type, subjectKey, null);
        var steps = resolveRoute(handler.route(p, applicant), applicant.userId());
        var id = UUID.randomUUID();
        jdbc.sql("""
                        insert into sys.approval_request
                            (id, type, summary, subject_key, applicant_id, payload, snapshot, status, round, current_step)
                        values (:id, :type, :summary, :subject, :applicant, cast(:payload as jsonb),
                                cast(:snapshot as jsonb), 'PENDING', 1, 1)
                        """)
                .param("id", id)
                .param("type", type)
                .param("summary", summary(handler.summary(p, applicant)))
                .param("subject", subjectKey)
                .param("applicant", applicant.userId())
                .param("payload", json.writeValueAsString(p))
                .param("snapshot", snapshotJson(handler.snapshot(p, applicant)))
                .update();
        insertSteps(id, 1, steps);
        addAction(id, 1, null, ApprovalAction.SUBMIT, applicant.userId(), null);
        var request = load(id);
        notifyCurrentStep(request);
        return toResponse(request, LocaleContextHolder.getLocale());
    }

    /**
     * 差し戻し后修改再申请（业务系统的修改接口中调用）：从第 1 步重新开始，路线重新计算。
     *
     * @param version 读取时的版本
     */
    @Transactional
    public ApprovalResponse resubmit(UUID id, Long version, Object payload) {
        var request = loadForUpdate(id);
        var me = currentUserId();
        if (!me.equals(request.applicantId())) throw notFoundUnlessVisible(request, me);
        OptimisticLock.check(version, request.version());
        if (request.status() != ApprovalStatus.RETURNED) throw ApiException.conflict("error.approvalNotReturned");
        var handler = handler(request.type());
        var applicant = currentApplicant();
        var p = cast(handler, payload);
        handler.validate(p, applicant);
        var subjectKey = handler.subjectKey(p, applicant);
        requireNoActive(request.type(), subjectKey, id);
        var steps = resolveRoute(handler.route(p, applicant), applicant.userId());
        var round = request.round() + 1;
        jdbc.sql("""
                        update sys.approval_request
                           set summary = :summary, subject_key = :subject, payload = cast(:payload as jsonb),
                               snapshot = cast(:snapshot as jsonb), status = 'PENDING', round = :round,
                               current_step = 1, submitted_at = now(), updated_at = now(), version = version + 1
                         where id = :id
                        """)
                .param("summary", summary(handler.summary(p, applicant)))
                .param("subject", subjectKey)
                .param("payload", json.writeValueAsString(p))
                .param("snapshot", snapshotJson(handler.snapshot(p, applicant)))
                .param("round", round)
                .param("id", id)
                .update();
        insertSteps(id, round, steps);
        addAction(id, round, null, ApprovalAction.RESUBMIT, me, null);
        var updated = load(id);
        notifyCurrentStep(updated);
        return toResponse(updated, LocaleContextHolder.getLocale());
    }

    /** 申请内容（业务系统的再申请画面读取时用）。只有能查看该申请的人可以读取 */
    public <P> P payload(UUID id, Class<P> type) {
        var request = load(id);
        requireVisible(request, currentUserId());
        return json.readValue(request.payload(), type);
    }

    /**
     * 对象的进行中（承认中、差し戻し中）申请，按 {@link ApprovalHandler#subjectKey} 批量查询（业务画面显示「申请中」、
     * 申请中禁止编辑对象等）。不检查查看权限：调用方按自己的画面权限决定是否返回给前端。
     *
     * @return subjectKey → 申请；没有进行中申请的 key 不在结果中
     */
    public Map<String, ApprovalRef> active(String type, Collection<String> subjectKeys) {
        if (subjectKeys.isEmpty()) return Map.of();
        return jdbc
                .sql("""
                        select id, subject_key, status, version from sys.approval_request
                         where type = :type and subject_key in (:keys) and status in ('PENDING', 'RETURNED')
                        """)
                .param("type", type)
                .param("keys", Set.copyOf(subjectKeys))
                .query((rs, i) -> new ApprovalRef(
                        rs.getObject("id", UUID.class),
                        rs.getString("subject_key"),
                        ApprovalStatus.valueOf(rs.getString("status")),
                        rs.getLong("version")))
                .list()
                .stream()
                .collect(Collectors.toMap(ApprovalRef::subjectKey, Function.identity()));
    }

    // ---------------------------------------------------------------- 承认人的操作

    @Transactional
    public ApprovalDetail approve(UUID id, Long version, String comment) {
        var request = loadForUpdate(id);
        var me = currentUserId();
        var step = requireActionable(request, me, version);
        var next = steps(id, request.round()).stream()
                .filter(s -> s.stepNo() == step.stepNo() + 1)
                .findFirst();
        // 最后一步：先执行业务处理（失败时什么都不写入，整体回滚）
        if (next.isEmpty()) runOnApproved(handler(request.type()), request, me);
        updateStep(step.id(), ApprovalStepStatus.APPROVED, me, comment);
        addAction(id, request.round(), step.stepNo(), ApprovalAction.APPROVE, me, comment);
        if (next.isPresent()) {
            jdbc.sql("update sys.approval_step set status = 'PENDING' where id = :id")
                    .param("id", next.get().id())
                    .update();
            jdbc.sql("""
                            update sys.approval_request
                               set current_step = :step, updated_at = now(), version = version + 1
                             where id = :id
                            """).param("step", next.get().stepNo()).param("id", id).update();
            notifyCurrentStep(load(id));
        } else {
            complete(id, ApprovalStatus.APPROVED);
            notifyApplicant(request, "approval.approved", false);
        }
        return detail(id);
    }

    /** 差し戻し：申请人修改后再申请（从第 1 步重新开始）。必须写理由 */
    @Transactional
    public ApprovalDetail returnToApplicant(UUID id, Long version, String comment) {
        return finishStep(
                id,
                version,
                requireComment(comment),
                ApprovalStepStatus.RETURNED,
                ApprovalStatus.RETURNED,
                ApprovalAction.RETURN,
                "approval.returned");
    }

    /** 却下：结束，不能再修改。必须写理由 */
    @Transactional
    public ApprovalDetail reject(UUID id, Long version, String comment) {
        return finishStep(
                id,
                version,
                requireComment(comment),
                ApprovalStepStatus.REJECTED,
                ApprovalStatus.REJECTED,
                ApprovalAction.REJECT,
                "approval.rejected");
    }

    /** 取下げ：申请人在承认中、差し戻し中随时可以撤回 */
    @Transactional
    public ApprovalDetail withdraw(UUID id, Long version) {
        var request = loadForUpdate(id);
        var me = currentUserId();
        if (!me.equals(request.applicantId())) throw notFoundUnlessVisible(request, me);
        OptimisticLock.check(version, request.version());
        if (!request.status().active()) throw ApiException.conflict("error.approvalFinished");
        // 通知对象：这一回已处理的人与正轮到的承认人（在状态改变前计算）
        var recipients = new LinkedHashSet<UUID>();
        steps(id, request.round()).forEach(s -> {
            if (s.actedBy() != null) recipients.add(s.actedBy());
        });
        if (request.status() == ApprovalStatus.PENDING) recipients.addAll(currentApprovers(request));
        cancelOpenSteps(id, request.round());
        complete(id, ApprovalStatus.WITHDRAWN);
        addAction(id, request.round(), null, ApprovalAction.WITHDRAW, me, null);
        notifications.notify(recipients, notification("approval.withdrawn", request, true));
        return detail(id);
    }

    private ApprovalDetail finishStep(
            UUID id,
            Long version,
            String comment,
            ApprovalStepStatus stepStatus,
            ApprovalStatus status,
            ApprovalAction action,
            String notificationType) {
        var request = loadForUpdate(id);
        var me = currentUserId();
        var step = requireActionable(request, me, version);
        updateStep(step.id(), stepStatus, me, comment);
        cancelOpenSteps(id, request.round());
        if (status == ApprovalStatus.RETURNED) {
            jdbc.sql("""
                            update sys.approval_request
                               set status = 'RETURNED', current_step = null, updated_at = now(), version = version + 1
                             where id = :id
                            """).param("id", id).update();
        } else {
            complete(id, status);
        }
        addAction(id, request.round(), step.stepNo(), action, me, comment);
        notifyApplicant(request, notificationType, true);
        return detail(id);
    }

    // ---------------------------------------------------------------- 查询

    /** 承认待ち：轮到当前用户承认的申请 */
    public PageResult<ApprovalResponse> inbox(ApprovalQuery q) {
        var me = currentUserId();
        var where = new StringBuilder("""
                r.status = 'PENDING' and r.applicant_id <> :me and exists (
                    select 1 from sys.approval_step s
                     where s.request_id = r.id and s.round = r.round and s.step_no = r.current_step
                       and (s.permission in (:perms) or exists (
                            select 1 from sys.approval_step_approver a where a.step_id = s.id and a.user_id = :me)))
                """);
        var params = new HashMap<String, Object>(Map.of("me", me, "perms", permsParam()));
        return page(where, params, q, "r.submitted_at desc");
    }

    public long inboxCount() {
        var me = currentUserId();
        return jdbc.sql("""
                        select count(*) from sys.approval_request r
                         where r.status = 'PENDING' and r.applicant_id <> :me and exists (
                            select 1 from sys.approval_step s
                             where s.request_id = r.id and s.round = r.round and s.step_no = r.current_step
                               and (s.permission in (:perms) or exists (
                                    select 1 from sys.approval_step_approver a
                                     where a.step_id = s.id and a.user_id = :me)))
                        """)
                .param("me", me)
                .param("perms", permsParam())
                .query(Long.class)
                .single();
    }

    /** 処理済み：当前用户承认、差し戻し、却下过的申请 */
    public PageResult<ApprovalResponse> processed(ApprovalQuery q) {
        var where = new StringBuilder("""
                exists (select 1 from sys.approval_action x
                         where x.request_id = r.id and x.actor_id = :me and x.action in ('APPROVE', 'RETURN', 'REJECT'))
                """);
        return page(where, new HashMap<>(Map.of("me", currentUserId())), q, "r.updated_at desc");
    }

    /** 申請一覧：当前用户提交的申请 */
    public PageResult<ApprovalResponse> mine(ApprovalQuery q) {
        return page(
                new StringBuilder("r.applicant_id = :me"),
                new HashMap<>(Map.of("me", currentUserId())),
                q,
                "r.submitted_at desc");
    }

    /** 全部申请：system:approval:view，或申请种类的 viewPermission（只限该种类） */
    public PageResult<ApprovalResponse> all(ApprovalQuery q) {
        var params = new HashMap<String, Object>();
        var where = new StringBuilder("true");
        if (!hasAuthority(SystemPermissions.APPROVAL_VIEW)) {
            var types = viewableTypes();
            if (types.isEmpty()) throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
            where.append(" and r.type in (:viewable)");
            params.put("viewable", types);
        }
        return page(where, params, q, "r.submitted_at desc");
    }

    /** 已注册的申请种类（名称按请求语言） */
    public List<ApprovalTypeResponse> types() {
        var locale = LocaleContextHolder.getLocale();
        var all = hasAuthority(SystemPermissions.APPROVAL_VIEW);
        var viewable = viewableTypes();
        return handlers.keySet().stream()
                .sorted()
                .map(t -> new ApprovalTypeResponse(t, typeName(t, locale), all || viewable.contains(t)))
                .toList();
    }

    /** 详细。申请人、承认人（含曾经可承认的人）、可查看全部的人以外返回 404 */
    public ApprovalDetail detail(UUID id) {
        var request = load(id);
        var me = currentUserId();
        requireVisible(request, me);
        var locale = LocaleContextHolder.getLocale();
        var steps = steps(id, request.round());
        var approvers = stepApprovers(steps.stream().map(Step::id).toList());
        var actions = jdbc.sql("""
                        select round, step_no, action, actor_id, acted_at, comment from sys.approval_action
                         where request_id = :id order by acted_at, id
                        """)
                .param("id", id)
                .query((rs, i) -> new ActionRow(
                        rs.getInt("round"),
                        (Integer) rs.getObject("step_no"),
                        ApprovalAction.valueOf(rs.getString("action")),
                        rs.getObject("actor_id", UUID.class),
                        rs.getTimestamp("acted_at").toInstant(),
                        rs.getString("comment")))
                .list();
        // 各回的步骤名（时间线中显示「第 n 步：xx」）
        var stepNames = new HashMap<String, String>();
        jdbc.sql("select round, step_no, name_key from sys.approval_step where request_id = :id")
                .param("id", id)
                .query((rs, i) -> Map.entry(rs.getInt("round") + ":" + rs.getInt("step_no"), rs.getString("name_key")))
                .list()
                .forEach(e -> stepNames.put(e.getKey(), e.getValue()));
        var ids = new HashSet<UUID>();
        steps.forEach(s -> ids.add(s.actedBy()));
        approvers.values().forEach(ids::addAll);
        actions.forEach(a -> ids.add(a.actorId()));
        var names = userNames.ofIds(ids);
        var stepResponses = steps.stream()
                .map(s -> new StepResponse(
                        s.stepNo(),
                        text(s.nameKey(), locale),
                        s.status(),
                        approvers.getOrDefault(s.id(), List.of()).stream()
                                .map(names::name)
                                .toList(),
                        names.name(s.actedBy()),
                        s.actedAt(),
                        s.comment()))
                .toList();
        var actionResponses = actions.stream()
                .map(a -> new ActionResponse(
                        a.round(),
                        a.stepNo(),
                        a.stepNo() == null ? null : text(stepNames.get(a.round() + ":" + a.stepNo()), locale),
                        a.action(),
                        names.name(a.actorId()),
                        a.actedAt(),
                        a.comment()))
                .toList();
        var isApplicant = me.equals(request.applicantId());
        return new ApprovalDetail(
                toResponse(request, locale),
                json.readValue(request.payload(), MAP),
                request.snapshot() == null ? null : json.readValue(request.snapshot(), MAP),
                stepResponses,
                actionResponses,
                canAct(request, me),
                isApplicant && request.status().active(),
                isApplicant && request.status() == ApprovalStatus.RETURNED);
    }

    // ---------------------------------------------------------------- 内部处理

    @SuppressWarnings("unchecked")
    private ApprovalHandler<Object> handler(String type) {
        var handler = handlers.get(type);
        if (handler == null) throw new IllegalArgumentException("unknown approval type: " + type);
        return (ApprovalHandler<Object>) handler;
    }

    private static Object cast(ApprovalHandler<Object> handler, Object payload) {
        if (!handler.payloadType().isInstance(payload))
            throw new IllegalArgumentException(
                    "payload must be " + handler.payloadType().getName());
        return payload;
    }

    private void runOnApproved(ApprovalHandler<Object> handler, Request request, UUID approver) {
        var payload = json.readValue(request.payload(), handler.payloadType());
        handler.onApproved(
                payload, new ApprovalContext(request.id(), request.applicantId(), approver, request.snapshot(), json));
    }

    private void requireNoActive(String type, String subjectKey, UUID exclude) {
        if (subjectKey == null) return;
        var exists = jdbc.sql("""
                        select count(*) from sys.approval_request
                         where type = :type and subject_key = :key and status in ('PENDING', 'RETURNED')
                           and (cast(:exclude as uuid) is null or id <> cast(:exclude as uuid))
                        """)
                        .param("type", type)
                        .param("key", subjectKey)
                        .param("exclude", exclude == null ? null : exclude.toString())
                        .query(Long.class)
                        .single()
                > 0;
        if (exists) throw ApiException.conflict("error.approvalDuplicate");
    }

    /** 每一步至少要有一位申请人以外的承认人；指定用户只保留启用中的、申请人以外的人 */
    private List<ResolvedStep> resolveRoute(List<ApprovalStepDef> route, UUID applicant) {
        if (route == null || route.isEmpty()) throw new IllegalStateException("approval route must not be empty");
        var resolved = new ArrayList<ResolvedStep>();
        for (var def : route) {
            if (def.permission() != null) {
                if (holders.all(def.permission(), Set.of(applicant)).isEmpty())
                    throw ApiException.badRequest("error.approvalNoApprover");
                resolved.add(new ResolvedStep(def.nameKey(), def.permission(), List.of()));
            } else {
                var users = activeUsers(def.userIds()).stream()
                        .filter(u -> !u.equals(applicant))
                        .toList();
                if (users.isEmpty()) throw ApiException.badRequest("error.approvalNoApprover");
                resolved.add(new ResolvedStep(def.nameKey(), null, users));
            }
        }
        return resolved;
    }

    private void insertSteps(UUID requestId, int round, List<ResolvedStep> steps) {
        for (int i = 0; i < steps.size(); i++) {
            var step = steps.get(i);
            var stepId = UUID.randomUUID();
            jdbc.sql("""
                            insert into sys.approval_step (id, request_id, round, step_no, name_key, permission, status)
                            values (:id, :request, :round, :no, :name, :permission, :status)
                            """)
                    .param("id", stepId)
                    .param("request", requestId)
                    .param("round", round)
                    .param("no", i + 1)
                    .param("name", step.nameKey())
                    .param("permission", step.permission())
                    .param("status", i == 0 ? "PENDING" : "WAITING")
                    .update();
            for (var user : step.userIds()) {
                jdbc.sql("insert into sys.approval_step_approver (step_id, user_id) values (:step, :user)")
                        .param("step", stepId)
                        .param("user", user)
                        .update();
            }
        }
    }

    private void addAction(
            UUID requestId, int round, Integer stepNo, ApprovalAction action, UUID actor, String comment) {
        jdbc.sql("""
                        insert into sys.approval_action (request_id, round, step_no, action, actor_id, acted_at, comment)
                        values (:request, :round, :step, :action, :actor, clock_timestamp(), :comment)
                        """)
                .param("request", requestId)
                .param("round", round)
                .param("step", stepNo)
                .param("action", action.name())
                .param("actor", actor)
                .param("comment", blankToNull(comment))
                .update();
    }

    private void updateStep(UUID stepId, ApprovalStepStatus status, UUID actor, String comment) {
        jdbc.sql("""
                        update sys.approval_step
                           set status = :status, acted_by = :actor, acted_at = now(), comment = :comment
                         where id = :id
                        """)
                .param("status", status.name())
                .param("actor", actor)
                .param("comment", blankToNull(comment))
                .param("id", stepId)
                .update();
    }

    private void cancelOpenSteps(UUID requestId, int round) {
        jdbc.sql("""
                        update sys.approval_step set status = 'CANCELLED'
                         where request_id = :id and round = :round and status in ('WAITING', 'PENDING')
                        """).param("id", requestId).param("round", round).update();
    }

    private void complete(UUID id, ApprovalStatus status) {
        jdbc.sql("""
                        update sys.approval_request
                           set status = :status, current_step = null, completed_at = now(), updated_at = now(),
                               version = version + 1
                         where id = :id
                        """).param("status", status.name()).param("id", id).update();
    }

    /** 承认人的操作前的检查：可见 → 版本 → 状态 → 是否轮到自己 */
    private Step requireActionable(Request request, UUID me, Long version) {
        requireVisible(request, me);
        OptimisticLock.check(version, request.version());
        if (request.status() != ApprovalStatus.PENDING) throw ApiException.conflict("error.approvalNotPending");
        if (!canAct(request, me)) throw new ApiException(HttpStatus.FORBIDDEN, "error.approvalNotApprover");
        return currentStep(request);
    }

    private boolean canAct(Request request, UUID me) {
        if (request.status() != ApprovalStatus.PENDING || me.equals(request.applicantId())) return false;
        var step = currentStep(request);
        if (step.permission() != null) return hasAuthority(step.permission());
        return stepApprovers(List.of(step.id()))
                .getOrDefault(step.id(), List.of())
                .contains(me);
    }

    private Step currentStep(Request request) {
        return steps(request.id(), request.round()).stream()
                .filter(s -> request.currentStep() != null && s.stepNo() == request.currentStep())
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("current step not found: " + request.id()));
    }

    private void requireVisible(Request request, UUID me) {
        if (!visible(request, me)) throw ApiException.notFound("error.approvalNotFound");
    }

    private ApiException notFoundUnlessVisible(Request request, UUID me) {
        return visible(request, me)
                ? new ApiException(HttpStatus.FORBIDDEN, "error.forbidden")
                : ApiException.notFound("error.approvalNotFound");
    }

    private boolean visible(Request request, UUID me) {
        if (me.equals(request.applicantId()) || hasAuthority(SystemPermissions.APPROVAL_VIEW)) return true;
        var handler = handlers.get(request.type());
        if (handler != null && handler.viewPermission() != null && hasAuthority(handler.viewPermission())) return true;
        return jdbc.sql("""
                        select count(*) from sys.approval_step s
                         where s.request_id = :id
                           and (s.permission in (:perms) or s.acted_by = :me
                                or exists (select 1 from sys.approval_step_approver a
                                            where a.step_id = s.id and a.user_id = :me))
                        """)
                        .param("id", request.id())
                        .param("perms", permsParam())
                        .param("me", me)
                        .query(Long.class)
                        .single()
                > 0;
    }

    // ---------------------------------------------------------------- 通知

    private void notifyCurrentStep(Request request) {
        notifications.notify(currentApprovers(request), notification("approval.requested", request, true));
    }

    private void notifyApplicant(Request request, String type, boolean withActor) {
        notifications.notify(request.applicantId(), notification(type, request, withActor));
    }

    /** 文案参数：[操作人姓名,] 申请种类名（按查看者语言翻译）, 概要 */
    private Notification notification(String type, Request request, boolean withActor) {
        var typeName = Notification.message(TYPE_KEY_PREFIX + request.type());
        var n = withActor
                ? Notification.of(type, currentUserName(), typeName, request.summary())
                : Notification.of(type, typeName, request.summary());
        return n.link("/approvals/" + request.id()).withMail();
    }

    /** 正轮到的步骤的承认人（申请人除外） */
    private Set<UUID> currentApprovers(Request request) {
        var step = currentStep(request);
        if (step.permission() != null)
            return new LinkedHashSet<>(holders.recipients(step.permission(), Set.of(request.applicantId())));
        return new LinkedHashSet<>(stepApprovers(List.of(step.id())).getOrDefault(step.id(), List.of()));
    }

    private List<UUID> activeUsers(Collection<UUID> ids) {
        if (ids.isEmpty()) return List.of();
        var active = new HashSet<>(
                jdbc.sql("select id from sys.app_user where id in (:ids) and deleted_at is null and status = 'ACTIVE'")
                        .param("ids", ids)
                        .query(UUID.class)
                        .list());
        return ids.stream().filter(active::contains).toList();
    }

    // ---------------------------------------------------------------- 读取

    private PageResult<ApprovalResponse> page(
            StringBuilder where, Map<String, Object> params, ApprovalQuery q, String order) {
        var page = q.page() == null || q.page() < 1 ? 1 : q.page();
        var size = q.pageSize() == null || q.pageSize() < 1 ? DEFAULT_PAGE_SIZE : Math.min(q.pageSize(), MAX_PAGE_SIZE);
        if (q.type() != null && !q.type().isBlank()) {
            where.append(" and r.type = :type");
            params.put("type", q.type());
        }
        if (q.status() != null && !q.status().isBlank()) {
            ApprovalStatus status;
            try {
                status = ApprovalStatus.from(q.status());
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("error.badRequest");
            }
            where.append(" and r.status = :status");
            params.put("status", status.name());
        }
        if (q.keyword() != null && !q.keyword().isBlank()) {
            where.append(" and (r.summary ilike :keyword or u.name ilike :keyword)");
            params.put("keyword", "%" + q.keyword().trim().replace("%", "\\%").replace("_", "\\_") + "%");
        }
        var total = jdbc.sql("select count(*) from sys.approval_request r join sys.app_user u on u.id = r.applicant_id"
                        + " where " + where)
                .params(params)
                .query(Long.class)
                .single();
        var rows = jdbc.sql(SELECT + " where " + where + " order by " + order + ", r.id limit :limit offset :offset")
                .params(params)
                .param("limit", size)
                .param("offset", (page - 1) * size)
                .query(ApprovalService::mapRequest)
                .list();
        var locale = LocaleContextHolder.getLocale();
        return new PageResult<>(rows.stream().map(r -> toResponse(r, locale)).toList(), total, page, size);
    }

    private Request load(UUID id) {
        return jdbc.sql(SELECT + " where r.id = :id")
                .param("id", id)
                .query(ApprovalService::mapRequest)
                .optional()
                .orElseThrow(() -> ApiException.notFound("error.approvalNotFound"));
    }

    /** 行锁：同一申请的并发操作按顺序处理，后一个因版本不一致返回 409 */
    private Request loadForUpdate(UUID id) {
        var locked = jdbc.sql("select id from sys.approval_request where id = :id for update")
                .param("id", id)
                .query(UUID.class)
                .optional();
        if (locked.isEmpty()) throw ApiException.notFound("error.approvalNotFound");
        return load(id);
    }

    private List<Step> steps(UUID requestId, int round) {
        return jdbc.sql("""
                        select id, step_no, name_key, permission, status, acted_by, acted_at, comment
                          from sys.approval_step where request_id = :id and round = :round order by step_no
                        """)
                .param("id", requestId)
                .param("round", round)
                .query((rs, i) -> new Step(
                        rs.getObject("id", UUID.class),
                        rs.getInt("step_no"),
                        rs.getString("name_key"),
                        rs.getString("permission"),
                        ApprovalStepStatus.valueOf(rs.getString("status")),
                        rs.getObject("acted_by", UUID.class),
                        instant(rs, "acted_at"),
                        rs.getString("comment")))
                .list();
    }

    private Map<UUID, List<UUID>> stepApprovers(Collection<UUID> stepIds) {
        if (stepIds.isEmpty()) return Map.of();
        return jdbc
                .sql("select step_id, user_id from sys.approval_step_approver where step_id in (:ids)")
                .param("ids", stepIds)
                .query((rs, i) -> Map.entry(rs.getObject("step_id", UUID.class), rs.getObject("user_id", UUID.class)))
                .list()
                .stream()
                .collect(Collectors.groupingBy(
                        Map.Entry::getKey, Collectors.mapping(Map.Entry::getValue, Collectors.toList())));
    }

    private static Request mapRequest(ResultSet rs, int i) throws SQLException {
        return new Request(
                rs.getObject("id", UUID.class),
                rs.getString("type"),
                rs.getString("summary"),
                rs.getObject("applicant_id", UUID.class),
                rs.getString("applicant_name"),
                rs.getString("payload"),
                rs.getString("snapshot"),
                ApprovalStatus.valueOf(rs.getString("status")),
                rs.getInt("round"),
                (Integer) rs.getObject("current_step"),
                rs.getString("step_name_key"),
                rs.getTimestamp("submitted_at").toInstant(),
                instant(rs, "completed_at"),
                rs.getTimestamp("updated_at").toInstant(),
                rs.getLong("version"));
    }

    private ApprovalResponse toResponse(Request r, Locale locale) {
        return new ApprovalResponse(
                r.id(),
                r.type(),
                typeName(r.type(), locale),
                r.summary(),
                r.status(),
                r.round(),
                r.currentStep(),
                r.stepNameKey() == null ? null : text(r.stepNameKey(), locale),
                r.applicantId(),
                r.applicantName(),
                r.submittedAt(),
                r.completedAt(),
                r.updatedAt(),
                r.version());
    }

    // ---------------------------------------------------------------- 小工具

    private String typeName(String type, Locale locale) {
        return messages.getMessage(TYPE_KEY_PREFIX + type, null, type, locale);
    }

    private String text(String key, Locale locale) {
        return key == null ? null : messages.getMessage(key, null, key, locale);
    }

    private String snapshotJson(Object snapshot) {
        return snapshot == null ? null : json.writeValueAsString(snapshot);
    }

    private static String summary(String summary) {
        if (summary == null || summary.isBlank()) return "-";
        return summary.length() > 200 ? summary.substring(0, 200) : summary;
    }

    private static String requireComment(String comment) {
        if (comment == null || comment.isBlank())
            throw ApiException.badRequest("error.approvalCommentRequired").withField("comment");
        return comment.trim();
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        var ts = rs.getTimestamp(column);
        return ts == null ? null : ts.toInstant();
    }

    private Set<String> viewableTypes() {
        return handlers.values().stream()
                .filter(h -> h.viewPermission() != null && hasAuthority(h.viewPermission()))
                .map(ApprovalHandler::type)
                .collect(Collectors.toSet());
    }

    private static Set<String> authorities() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) return Set.of();
        return auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .collect(Collectors.toSet());
    }

    private static boolean hasAuthority(String permission) {
        return authorities().contains(permission);
    }

    /** SQL 的 in (:perms) 不能为空列表 */
    private static List<String> permsParam() {
        return Stream.concat(authorities().stream(), Stream.of("")).toList();
    }

    private static UUID currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException | NullPointerException e) {
            throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
        }
    }

    private String currentUserName() {
        var me = currentUserId();
        return userNames.ofIds(List.of(me)).name(me);
    }

    private Applicant currentApplicant() {
        var me = currentUserId();
        return new Applicant(me, userNames.ofIds(List.of(me)).name(me));
    }

    private record Request(
            UUID id,
            String type,
            String summary,
            UUID applicantId,
            String applicantName,
            String payload,
            String snapshot,
            ApprovalStatus status,
            int round,
            Integer currentStep,
            String stepNameKey,
            Instant submittedAt,
            Instant completedAt,
            Instant updatedAt,
            long version) {}

    private record Step(
            UUID id,
            int stepNo,
            String nameKey,
            String permission,
            ApprovalStepStatus status,
            UUID actedBy,
            Instant actedAt,
            String comment) {}

    private record ResolvedStep(String nameKey, String permission, List<UUID> userIds) {}

    private record ActionRow(
            int round, Integer stepNo, ApprovalAction action, UUID actorId, Instant actedAt, String comment) {}
}
