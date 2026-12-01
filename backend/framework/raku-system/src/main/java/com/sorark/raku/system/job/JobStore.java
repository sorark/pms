package com.sorark.raku.system.job;

import java.sql.Types;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 任务表的状态变化（原生 SQL）。领取用 {@code for update skip locked}，多台服务器、多个线程并发也只有一个领到；
 * 更新都带当前状态条件，避免覆盖其他服务器或取消操作的结果。
 */
public class JobStore {

    /** 领取到的任务 */
    public record Claimed(
            UUID id, String type, String params, String locale, UUID createdBy, int attempts, int maxAttempts) {}

    private final JdbcClient jdbc;

    public JobStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 新增任务；dedupKey 已存在时不新增，返回空 */
    public Optional<UUID> insert(
            String type,
            String params,
            String locale,
            int maxAttempts,
            Instant runAt,
            String dedupKey,
            UUID createdBy) {
        return jdbc.sql("""
                        insert into sys.job (type, params, locale, max_attempts, run_at, dedup_key, created_by)
                        values (:type, cast(:params as jsonb), :locale, :maxAttempts, coalesce(:runAt, now()), :dedupKey, :createdBy)
                        on conflict (dedup_key) where dedup_key is not null do nothing
                        returning id
                        """)
                .param("type", type)
                .param("params", params)
                .param("locale", locale)
                .param("maxAttempts", maxAttempts)
                .param("runAt", runAt == null ? null : OffsetDateTime.ofInstant(runAt, ZoneOffset.UTC))
                .param("dedupKey", dedupKey)
                .param("createdBy", createdBy, Types.OTHER)
                .query(UUID.class)
                .optional();
    }

    public Optional<UUID> findByDedupKey(String dedupKey) {
        return jdbc.sql("select id from sys.job where dedup_key = :key")
                .param("key", dedupKey)
                .query(UUID.class)
                .optional();
    }

    /** 领取最多 limit 个到期的任务，改为执行中 */
    public List<Claimed> claim(String worker, int limit) {
        return jdbc.sql("""
                        update sys.job j
                           set status = 'RUNNING', worker = :worker, attempts = j.attempts + 1,
                               started_at = now(), heartbeat_at = now(), progress = 0
                         where j.id in (select id from sys.job
                                         where status = 'QUEUED' and run_at <= now()
                                         order by run_at
                                         limit :limit
                                         for update skip locked)
                        returning j.id, j.type, j.params::text as params, j.locale, j.created_by, j.attempts, j.max_attempts
                        """)
                .param("worker", worker)
                .param("limit", limit)
                .query((rs, i) -> new Claimed(
                        rs.getObject("id", UUID.class),
                        rs.getString("type"),
                        rs.getString("params"),
                        rs.getString("locale"),
                        rs.getObject("created_by", UUID.class),
                        rs.getInt("attempts"),
                        rs.getInt("max_attempts")))
                .list();
    }

    /** 更新执行中任务的心跳，返回其中已被请求取消（或已不在执行中）的任务 */
    public Set<UUID> heartbeat(Collection<UUID> ids) {
        if (ids.isEmpty()) return Set.of();
        var alive = jdbc.sql("""
                        update sys.job set heartbeat_at = now() where id in (:ids) and status = 'RUNNING'
                        returning id, cancel_requested
                        """)
                .param("ids", ids)
                .query((rs, i) -> Map.entry(rs.getObject("id", UUID.class), rs.getBoolean("cancel_requested")))
                .list();
        var stop = new HashSet<>(ids);
        alive.stream().filter(e -> !e.getValue()).forEach(e -> stop.remove(e.getKey()));
        return stop;
    }

    /** 更新进度，返回是否已被请求取消 */
    public boolean progress(UUID id, int progress) {
        return jdbc.sql("""
                        update sys.job set progress = :progress, heartbeat_at = now() where id = :id and status = 'RUNNING'
                        returning cancel_requested
                        """)
                .param("id", id)
                .param("progress", progress)
                .query(Boolean.class)
                .optional()
                .orElse(true);
    }

    public boolean cancelRequested(UUID id) {
        return jdbc.sql("select status <> 'RUNNING' or cancel_requested from sys.job where id = :id")
                .param("id", id)
                .query(Boolean.class)
                .optional()
                .orElse(true);
    }

    public void message(UUID id, String message) {
        jdbc.sql("update sys.job set message = :message where id = :id")
                .param("id", id)
                .param("message", truncate(message, 1000))
                .update();
    }

    public void resultFile(UUID id, UUID fileId) {
        jdbc.sql("update sys.job set result_file_id = :fileId where id = :id")
                .param("id", id)
                .param("fileId", fileId, Types.OTHER)
                .update();
    }

    public void succeed(UUID id) {
        finish(id, "SUCCEEDED", null, null);
    }

    public void fail(UUID id, String errorCode, String errorMessage) {
        finish(id, "FAILED", errorCode, errorMessage);
    }

    public void cancelled(UUID id) {
        finish(id, "CANCELLED", null, null);
    }

    private void finish(UUID id, String status, String errorCode, String errorMessage) {
        jdbc.sql("""
                        update sys.job
                           set status = :status, error_code = :errorCode, error_message = :errorMessage,
                               progress = case when :status = 'SUCCEEDED' then 100 else progress end,
                               finished_at = now(), heartbeat_at = null
                         where id = :id and status = 'RUNNING'
                        """)
                .param("id", id)
                .param("status", status)
                .param("errorCode", truncate(errorCode, 100))
                .param("errorMessage", truncate(errorMessage, 1000))
                .update();
    }

    /** 失败后重新排队（delay 后执行） */
    public void retryLater(UUID id, Duration delay, String errorCode, String errorMessage) {
        jdbc.sql("""
                        update sys.job
                           set status = 'QUEUED', run_at = now() + make_interval(secs => :seconds),
                               error_code = :errorCode, error_message = :errorMessage, worker = null, heartbeat_at = null
                         where id = :id and status = 'RUNNING'
                        """)
                .param("id", id)
                .param("seconds", (double) delay.toSeconds())
                .param("errorCode", truncate(errorCode, 100))
                .param("errorMessage", truncate(errorMessage, 1000))
                .update();
    }

    /**
     * 取消：等待中的直接取消；执行中的设置取消请求，由处理在 {@link JobContext#checkCancelled()} 时结束。
     *
     * @return 是否已受理（已结束的任务返回 false）
     */
    public boolean requestCancel(UUID id) {
        return jdbc.sql("""
                        update sys.job
                           set cancel_requested = true,
                               status = case when status = 'QUEUED' then 'CANCELLED' else status end,
                               finished_at = case when status = 'QUEUED' then now() else finished_at end
                         where id = :id and status in ('QUEUED', 'RUNNING')
                        """).param("id", id).update() > 0;
    }

    /**
     * 回收心跳超时的任务（执行它的服务器已停止）：还能重试的重新排队，否则失败。
     *
     * @return 回收的件数
     */
    public int recoverStale(Duration timeout, String errorCode, String errorMessage) {
        return jdbc.sql("""
                        update sys.job
                           set status = case when cancel_requested then 'CANCELLED'
                                             when attempts < max_attempts then 'QUEUED' else 'FAILED' end,
                               finished_at = case when cancel_requested or attempts >= max_attempts then now() end,
                               error_code = case when cancel_requested then null else :errorCode end,
                               error_message = case when cancel_requested then null else :errorMessage end,
                               worker = null, heartbeat_at = null
                         where status = 'RUNNING' and heartbeat_at < now() - make_interval(secs => :seconds)
                        """)
                .param("seconds", (double) timeout.toSeconds())
                .param("errorCode", errorCode)
                .param("errorMessage", truncate(errorMessage, 1000))
                .update();
    }

    static String truncate(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
