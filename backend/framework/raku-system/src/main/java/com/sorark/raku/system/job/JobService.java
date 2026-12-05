package com.sorark.raku.system.job;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.api.Pageables;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.file.FileDtos.FileResponse;
import com.sorark.raku.system.file.FileObjectRepository;
import com.sorark.raku.system.job.JobDtos.JobQuery;
import com.sorark.raku.system.job.JobDtos.JobResponse;
import com.sorark.raku.system.job.JobDtos.RecentJobs;
import com.sorark.raku.system.permission.SystemPermissions;
import com.sorark.raku.system.user.UserNames;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * 异步任务的提交与查询。业务代码在自己的接口中（检查权限后）调用 {@link #submit}，返回值直接作为响应：
 *
 * <pre>{@code
 * @PostMapping("/export")
 * @PreAuthorize("hasAuthority('customer:view')")
 * public JobResponse export(@RequestBody CustomerQuery query) {
 *     return jobs.submit("customer.export", query);
 * }
 * }</pre>
 */
@Service
@Transactional(readOnly = true)
public class JobService {

    private static final Set<String> SORTABLE = Set.of("createdAt", "finishedAt");
    private static final List<JobStatus> ACTIVE = List.of(JobStatus.QUEUED, JobStatus.RUNNING);
    private static final int RECENT = 10;

    private final JobStore store;
    private final JobRepository repository;
    private final JobWorker worker;
    private final FileObjectRepository files;
    private final UserNames userNames;
    private final MessageSource messages;
    private final JsonMapper json;
    private final EntityManager entityManager;

    JobService(
            JobStore store,
            JobRepository repository,
            JobWorker worker,
            FileObjectRepository files,
            UserNames userNames,
            MessageSource messages,
            JsonMapper json,
            EntityManager entityManager) {
        this.store = store;
        this.repository = repository;
        this.worker = worker;
        this.files = files;
        this.userNames = userNames;
        this.messages = messages;
        this.json = json;
        this.entityManager = entityManager;
    }

    /** 提交任务（提交人为当前登录用户，语言为当前请求的语言），在当前事务提交后开始执行 */
    @Transactional
    public JobResponse submit(String type, Object params) {
        return submit(type, params, JobOptions.DEFAULT);
    }

    @Transactional
    public JobResponse submit(String type, Object params, JobOptions options) {
        var handler = worker.handler(type);
        if (handler == null) throw new IllegalArgumentException("unknown job type: " + type);
        var id = store.insert(
                        type,
                        params == null ? "{}" : json.writeValueAsString(params),
                        LocaleContextHolder.getLocale().toLanguageTag(),
                        handler.maxAttempts(),
                        options.runAt(),
                        options.dedupKey(),
                        options.system()
                                ? null
                                : currentUserId(
                                        SecurityContextHolder.getContext().getAuthentication()))
                .or(() -> store.findByDedupKey(options.dedupKey()))
                .orElseThrow();
        return toResponses(List.of(find(id))).getFirst();
    }

    /** 定时任务：同一类型、同一预定时刻只生成一条（多台服务器同时触发） */
    @Transactional
    public void enqueueScheduled(String type, Instant scheduledAt) {
        var handler = worker.handler(type);
        if (handler == null) throw new IllegalArgumentException("unknown job type: " + type);
        store.insert(
                type,
                "{}",
                null,
                handler.maxAttempts(),
                scheduledAt,
                "schedule:" + type + ":" + scheduledAt.getEpochSecond(),
                null);
    }

    public PageResult<JobResponse> list(JobQuery q, Authentication auth) {
        var all = Boolean.TRUE.equals(q.all());
        if (all && !has(auth, SystemPermissions.JOB_VIEW))
            throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
        var specs = new ArrayList<Specification<Job>>();
        if (!all) specs.add(createdBy(currentUserId(auth)));
        if (q.status() != null && !q.status().isBlank()) {
            JobStatus status;
            try {
                status = JobStatus.from(q.status());
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("error.badRequest");
            }
            specs.add((root, query, cb) -> cb.equal(root.get("status"), status));
        }
        if (q.type() != null && !q.type().isBlank())
            specs.add((root, query, cb) -> cb.equal(root.get("type"), q.type()));
        var page = repository.findAll(
                Specification.allOf(specs), Pageables.of(q.page(), q.pageSize(), q.sort(), SORTABLE));
        var responses = toResponses(page.getContent());
        return new PageResult<>(responses, page.getTotalElements(), page.getNumber() + 1, page.getSize());
    }

    /** 任务中心：自己的未结束件数与最近的任务 */
    public RecentJobs recent(Authentication auth) {
        var mine = createdBy(currentUserId(auth));
        var active = repository.count(
                mine.and((root, query, cb) -> root.get("status").in(ACTIVE)));
        var latest = repository.findAll(
                mine, PageRequest.of(0, RECENT, Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"))));
        return new RecentJobs(active, toResponses(latest.getContent()));
    }

    public JobResponse get(UUID id, Authentication auth) {
        return toResponses(List.of(readable(id, auth))).getFirst();
    }

    /** 取消：本人或有 system:job:edit 权限。等待中的立即取消；执行中的在处理检查取消时结束 */
    @Transactional
    public JobResponse cancel(UUID id, Authentication auth) {
        var job = readable(id, auth);
        if (!Objects.equals(job.getCreatedBy(), currentUserId(auth)) && !has(auth, SystemPermissions.JOB_EDIT)) {
            throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
        }
        if (!store.requestCancel(id)) throw ApiException.conflict("error.jobNotCancellable");
        entityManager.detach(job); // 状态已由 SQL 更新，重新读取
        return toResponses(List.of(find(id))).getFirst();
    }

    private Job readable(UUID id, Authentication auth) {
        var job = find(id);
        // 他人的任务：无权查看时与不存在相同，避免探测
        if (!Objects.equals(job.getCreatedBy(), currentUserId(auth)) && !has(auth, SystemPermissions.JOB_VIEW)) {
            throw ApiException.notFound("error.jobNotFound");
        }
        return job;
    }

    private Job find(UUID id) {
        // JobStore 用 SQL 更新，不经过 JPA：每次都从数据库读取
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.jobNotFound"));
    }

    private List<JobResponse> toResponses(Collection<Job> jobs) {
        var names = userNames.ofIds(jobs.stream().map(Job::getCreatedBy).toList());
        var fileIds =
                jobs.stream().map(Job::getResultFileId).filter(Objects::nonNull).toList();
        Map<UUID, FileResponse> resultFiles = fileIds.isEmpty()
                ? Map.of()
                : files.findAllByIdIn(fileIds).stream()
                        .map(FileResponse::from)
                        .collect(Collectors.toMap(FileResponse::id, Function.identity()));
        var locale = LocaleContextHolder.getLocale();
        // 状态由 JobStore 用 SQL 更新：不留在持久化上下文中，同一事务中再次读取时取到最新值
        jobs.forEach(entityManager::detach);
        return jobs.stream()
                .map(j -> new JobResponse(
                        j.getId(),
                        j.getType(),
                        messages.getMessage("job.type." + j.getType(), null, j.getType(), locale),
                        j.getStatus(),
                        j.getProgress(),
                        j.getMessage(),
                        j.getResultFileId() == null ? null : resultFiles.get(j.getResultFileId()),
                        j.getErrorMessage(),
                        j.getAttempts(),
                        j.getMaxAttempts(),
                        j.isCancelRequested(),
                        j.getCreatedBy(),
                        names.name(j.getCreatedBy()),
                        j.getCreatedAt(),
                        j.getStartedAt(),
                        j.getFinishedAt()))
                .toList();
    }

    private static Specification<Job> createdBy(UUID userId) {
        return userId == null
                ? (root, query, cb) -> cb.disjunction()
                : (root, query, cb) -> cb.equal(root.get("createdBy"), userId);
    }

    private static boolean has(Authentication auth, String authority) {
        return auth != null && auth.getAuthorities().stream().anyMatch(a -> authority.equals(a.getAuthority()));
    }

    private static UUID currentUserId(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) return null;
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
