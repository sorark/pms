package com.sorark.raku.system.job;

import com.sorark.raku.system.RakuSystemProperties;
import java.time.Clock;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.scheduling.support.CronExpression;

/**
 * 定时任务（{@code raku.system.job.schedules}）：到时刻向任务表加入一条任务。
 * 去重 key 为「类型 + 预定时刻」，多台服务器同时触发也只生成一条，由任意一台执行。
 * 服务器停止期间错过的时刻不补做。框架自带的定时处理（删除过期通知等）与配置的定时任务一起执行。
 */
public class JobScheduler implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(JobScheduler.class);

    private final JobService jobs;
    private final RakuSystemProperties properties;
    private final List<RakuSystemProperties.Schedule> schedules;
    private final Clock clock;
    private ScheduledExecutorService timer;
    private volatile boolean active;

    /**
     * @param builtIn 框架自带的定时处理（追加在 raku.system.job.schedules 之后）
     */
    public JobScheduler(
            JobService jobs,
            JobWorker worker,
            RakuSystemProperties properties,
            List<RakuSystemProperties.Schedule> builtIn,
            Clock clock) {
        this.jobs = jobs;
        this.properties = properties;
        this.schedules = Stream.concat(properties.job().schedules().stream(), builtIn.stream())
                .toList();
        this.clock = clock;
        // 配置错误在启动时发现
        for (var s : schedules) {
            if (worker.handler(s.type()) == null)
                throw new IllegalStateException("raku.system.job.schedules: unknown job type " + s.type());
            CronExpression.parse(s.cron());
        }
    }

    @Override
    public void start() {
        if (!properties.job().enabled() || schedules.isEmpty()) return;
        active = true;
        timer = Executors.newSingleThreadScheduledExecutor(
                Thread.ofPlatform().name("raku-job-scheduler").daemon().factory());
        for (var s : schedules) scheduleNext(s, CronExpression.parse(s.cron()), clock.instant());
    }

    private void scheduleNext(RakuSystemProperties.Schedule schedule, CronExpression cron, Instant after) {
        if (!active) return;
        var next = cron.next(ZonedDateTime.ofInstant(after, properties.zone()));
        if (next == null) return;
        var at = next.toInstant();
        var delay = Math.max(0, at.toEpochMilli() - clock.millis());
        timer.schedule(
                () -> {
                    try {
                        jobs.enqueueScheduled(schedule.type(), at);
                    } catch (RuntimeException e) {
                        log.error("failed to enqueue scheduled job {}", schedule.type(), e);
                    }
                    scheduleNext(schedule, cron, at);
                },
                delay,
                TimeUnit.MILLISECONDS);
    }

    @Override
    public void stop() {
        active = false;
        if (timer != null) timer.shutdownNow();
    }

    @Override
    public boolean isRunning() {
        return active;
    }
}
