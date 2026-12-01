package com.sorark.raku.system.job;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.file.FileService;
import com.sorark.raku.system.security.UserAuthorities;
import java.net.InetAddress;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.MessageSource;
import org.springframework.context.SmartLifecycle;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.databind.json.JsonMapper;

/**
 * 执行任务：定期领取到期的任务，在线程池中以提交人的身份与语言执行；定期更新心跳、回收超时的任务。
 * {@code raku.system.job.enabled=false} 时本服务器不执行（集成测试中用 {@link #runPending()} 同步执行）。
 */
public class JobWorker implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(JobWorker.class);

    private final Map<String, JobHandler<?>> handlers;
    private final JobStore store;
    private final FileService files;
    private final UserAuthorities authorities;
    private final MessageSource messages;
    private final JsonMapper json;
    private final RakuSystemProperties.Job config;
    private final Clock clock;
    private final String node;
    private final Map<UUID, JobContext> running = new ConcurrentHashMap<>();

    private ScheduledExecutorService timer;
    private ExecutorService pool;
    private Semaphore slots;
    private volatile boolean active;

    public JobWorker(
            List<JobHandler<?>> handlers,
            JobStore store,
            FileService files,
            UserAuthorities authorities,
            MessageSource messages,
            JsonMapper json,
            RakuSystemProperties properties,
            Clock clock) {
        this.handlers = handlers.stream().collect(Collectors.toMap(JobHandler::type, Function.identity(), (a, b) -> {
            throw new IllegalStateException("duplicate job type: " + a.type());
        }));
        this.store = store;
        this.files = files;
        this.authorities = authorities;
        this.messages = messages;
        this.json = json;
        this.config = properties.job();
        this.clock = clock;
        this.node = nodeName();
    }

    JobHandler<?> handler(String type) {
        return handlers.get(type);
    }

    // ---------- 生命周期 ----------

    @Override
    public void start() {
        if (!config.enabled()) return;
        active = true;
        slots = new Semaphore(config.concurrency());
        pool = Executors.newFixedThreadPool(
                config.concurrency(), Thread.ofPlatform().name("raku-job-", 1).factory());
        timer = Executors.newSingleThreadScheduledExecutor(
                Thread.ofPlatform().name("raku-job-timer").daemon().factory());
        timer.scheduleWithFixedDelay(this::poll, 1000, config.pollInterval().toMillis(), TimeUnit.MILLISECONDS);
        var beat = config.heartbeatInterval().toMillis();
        timer.scheduleWithFixedDelay(this::maintain, beat, beat, TimeUnit.MILLISECONDS);
        log.info("job worker {} started (concurrency {})", node, config.concurrency());
    }

    @Override
    public void stop() {
        if (!active) return;
        active = false;
        timer.shutdownNow();
        pool.shutdown();
        try {
            // 等待执行中的任务结束；超时的任务心跳停止，之后由其他服务器（或重启后）回收
            if (!pool.awaitTermination(config.shutdownTimeout().toMillis(), TimeUnit.MILLISECONDS)) {
                running.values().forEach(JobContext::markCancelled);
                pool.shutdownNow();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    @Override
    public boolean isRunning() {
        return active;
    }

    /** 晚于其他 Bean 启动、先于其他 Bean 停止（停止时仍可访问数据库） */
    @Override
    public int getPhase() {
        return Integer.MAX_VALUE - 100;
    }

    private void poll() {
        try {
            while (active) {
                var free = slots.availablePermits();
                if (free == 0) return;
                var claimed = store.claim(node, free);
                if (claimed.isEmpty()) return;
                for (var job : claimed) {
                    slots.acquireUninterruptibly();
                    pool.execute(() -> {
                        try {
                            execute(job);
                        } finally {
                            slots.release();
                        }
                    });
                }
            }
        } catch (RuntimeException e) {
            log.warn("job poll failed", e);
        }
    }

    private void maintain() {
        try {
            for (var id : store.heartbeat(running.keySet())) {
                var ctx = running.get(id);
                if (ctx != null) ctx.markCancelled();
            }
            var recovered = store.recoverStale(
                    config.staleTimeout(),
                    "error.jobInterrupted",
                    messages.getMessage("error.jobInterrupted", null, Locale.getDefault()));
            if (recovered > 0) log.warn("recovered {} stale job(s)", recovered);
        } catch (RuntimeException e) {
            log.warn("job maintenance failed", e);
        }
    }

    /**
     * 在当前线程中执行所有到期的任务，返回执行的件数。用于集成测试（{@code raku.system.job.enabled=false}），
     * 测试事务中提交的任务也能执行。
     */
    public int runPending() {
        var count = 0;
        List<JobStore.Claimed> claimed;
        while (!(claimed = store.claim(node, 10)).isEmpty()) {
            for (var job : claimed) {
                execute(job);
                count++;
            }
        }
        return count;
    }

    // ---------- 执行 ----------

    void execute(JobStore.Claimed job) {
        var locale = job.locale() == null ? Locale.getDefault() : Locale.forLanguageTag(job.locale());
        var ctx = new JobContext(job.id(), job.createdBy(), locale, job.attempts(), store, files, messages, clock);
        var previousSecurity = SecurityContextHolder.getContext();
        var previousLocale = LocaleContextHolder.getLocaleContext();
        running.put(job.id(), ctx);
        try {
            LocaleContextHolder.setLocale(locale);
            run(job, ctx);
        } finally {
            running.remove(job.id());
            SecurityContextHolder.setContext(previousSecurity);
            LocaleContextHolder.setLocaleContext(previousLocale);
        }
    }

    private void run(JobStore.Claimed job, JobContext ctx) {
        var handler = handlers.get(job.type());
        try {
            if (handler == null) throw ApiException.badRequest("error.jobTypeUnknown");
            runAs(job.createdBy());
            invoke(handler, job.params(), ctx);
            store.succeed(job.id());
        } catch (JobCancelledException e) {
            store.cancelled(job.id());
        } catch (ApiException e) {
            // 业务错误：重试也不会成功
            store.fail(job.id(), e.code(), ctx.text(e.code(), e.args()));
        } catch (Exception e) {
            if (ctx.cancelledFlag()) {
                store.cancelled(job.id());
                return;
            }
            var message = ctx.text("error.jobFailed");
            if (job.attempts() < job.maxAttempts()) {
                log.warn(
                        "job {} ({}) failed, attempt {}/{}",
                        job.id(),
                        job.type(),
                        job.attempts(),
                        job.maxAttempts(),
                        e);
                store.retryLater(job.id(), retryDelay(job.attempts()), "error.jobFailed", message);
            } else {
                log.error("job {} ({}) failed", job.id(), job.type(), e);
                store.fail(job.id(), "error.jobFailed", message);
            }
        }
    }

    private <P> void invoke(JobHandler<P> handler, String params, JobContext ctx) throws Exception {
        var type = handler.paramsType();
        P value = type == Void.class ? null : json.readValue(params, type);
        handler.run(value, ctx);
    }

    /** 以提交人的身份执行（权限按当前的角色计算）；用户已删除或禁用时不执行 */
    private void runAs(UUID userId) {
        var context = SecurityContextHolder.createEmptyContext();
        if (userId != null) {
            var user = authorities
                    .activeUser(userId)
                    .orElseThrow(() -> ApiException.badRequest("error.jobUserUnavailable"));
            var granted = new ArrayList<SimpleGrantedAuthority>();
            authorities.authoritiesOf(user).forEach(a -> granted.add(new SimpleGrantedAuthority(a)));
            context.setAuthentication(
                    UsernamePasswordAuthenticationToken.authenticated(userId.toString(), null, granted));
        }
        SecurityContextHolder.setContext(context);
    }

    private Duration retryDelay(int attempts) {
        return config.retryDelay().multipliedBy(Math.max(attempts, 1));
    }

    private static String nodeName() {
        String host;
        try {
            host = InetAddress.getLocalHost().getHostName();
        } catch (Exception e) {
            host = "unknown";
        }
        var name = host + "-" + UUID.randomUUID().toString().substring(0, 8);
        return name.length() > 100 ? name.substring(name.length() - 100) : name;
    }
}
