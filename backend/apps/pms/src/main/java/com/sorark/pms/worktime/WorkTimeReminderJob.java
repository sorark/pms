package com.sorark.pms.worktime;

import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/**
 * 作業表の未提出通知（raku.system.job.schedules で起動）。月の前半に動いたときは前月、後半（月末）に動いたときは当月の
 * 作業表を対象にする。演示配置は月末と 3 日の 9:00（月末に当月の提出を促し、3 日にまだ出していない人へ前月分を再通知）。
 */
@Component
class WorkTimeReminderJob implements JobHandler<Void> {

    static final String TYPE = "worktime.reminder";

    private final WorkTimeService workTimes;
    private final RakuSystemProperties system;
    private final Clock clock;

    /** @Lazy：JobWorker → 本任务 → 通知 → 邮件 → JobWorker の循環を避ける */
    WorkTimeReminderJob(@Lazy WorkTimeService workTimes, RakuSystemProperties system, Clock clock) {
        this.workTimes = workTimes;
        this.system = system;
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
        var month = targetMonth(LocalDate.now(clock.withZone(system.zone())));
        ctx.message("job.worktimeReminder.done", month.toString(), workTimes.remindUnsubmitted(month, null, null));
    }

    /** 15 日までは前月、16 日以降は当月 */
    static YearMonth targetMonth(LocalDate today) {
        var ym = YearMonth.from(today);
        return today.getDayOfMonth() <= 15 ? ym.minusMonths(1) : ym;
    }
}
