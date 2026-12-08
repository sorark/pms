package com.sorark.pms.invoice;

import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/** 毎日の督促（raku.system.job.schedules で起動）。通知は 1 枚 1 回なので再実行しても重複しない */
@Component
class InvoiceDunningJob implements JobHandler<Void> {

    static final String TYPE = "invoice.dunning";

    private final InvoiceDunningService dunning;

    /** @Lazy：JobWorker → 本任务 → 通知 → 邮件 → JobWorker の循環を避ける */
    InvoiceDunningJob(@Lazy InvoiceDunningService dunning) {
        this.dunning = dunning;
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
        ctx.message("job.invoiceDunning.done", dunning.notifyOverdue());
    }
}
