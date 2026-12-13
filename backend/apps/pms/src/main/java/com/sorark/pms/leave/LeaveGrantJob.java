package com.sorark.pms.leave;

import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;

/** 年休の自動付与（raku.system.job.schedules で毎日起動。入社日から半年・以降 1 年ごとの付与日に登録する） */
@Component
class LeaveGrantJob implements JobHandler<Void> {

    static final String TYPE = "leave.grant";

    private final LeaveService leaves;

    LeaveGrantJob(@Lazy LeaveService leaves) {
        this.leaves = leaves;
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
        ctx.message("job.leaveGrant.done", leaves.grantAll());
    }
}
