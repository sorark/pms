package com.sorark.sample.customer;

import com.sorark.raku.system.job.JobContext;
import com.sorark.raku.system.job.JobHandler;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * 定时任务示例：每天汇总客户件数（application.yaml 的 raku.system.job.schedules）。
 * 没有提交人，以系统身份执行；失败时最多重试 3 次。
 */
@Component
class CustomerSummaryJob implements JobHandler<Void> {

    static final String TYPE = "customer.dailySummary";

    private final JdbcClient jdbc;

    CustomerSummaryJob(JdbcClient jdbc) {
        this.jdbc = jdbc;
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
        // 原生 SQL 不会自动排除逻辑删除的数据
        var counts = jdbc.sql("""
                        select count(*) as total, count(*) filter (where status = 'ACTIVE') as active
                          from customer where deleted_at is null
                        """)
                .query((rs, i) -> new long[] {rs.getLong("total"), rs.getLong("active")})
                .single();
        ctx.message("job.customerSummary.done", counts[0], counts[1]);
    }
}
