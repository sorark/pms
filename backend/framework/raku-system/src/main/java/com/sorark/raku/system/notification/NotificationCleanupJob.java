package com.sorark.raku.system.notification;

import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import java.sql.Timestamp;
import java.time.Clock;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** 删除保存期限（raku.system.notification.retention）已过的通知。由框架按 cleanup-cron 定时执行。 */
@Component
public class NotificationCleanupJob implements JobHandler<Void> {

    public static final String TYPE = "raku.notification.cleanup";

    // 不依赖 NotificationService：它经由邮件依赖任务服务，而任务服务又需要所有 JobHandler（循环依赖）
    private final JdbcClient jdbc;
    private final RakuSystemProperties properties;
    private final Clock clock;

    NotificationCleanupJob(JdbcClient jdbc, RakuSystemProperties properties, Clock clock) {
        this.jdbc = jdbc;
        this.properties = properties;
        this.clock = clock;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<Void> paramsType() {
        return Void.class;
    }

    @Override
    public int maxAttempts() {
        return 3;
    }

    @Override
    public void run(Void params, JobContext ctx) {
        var before = clock.instant().minus(properties.notification().retention());
        var deleted = jdbc.sql("delete from sys.notification where created_at < :before")
                .param("before", Timestamp.from(before))
                .update();
        ctx.message("job.notificationCleanup.done", deleted);
    }
}
