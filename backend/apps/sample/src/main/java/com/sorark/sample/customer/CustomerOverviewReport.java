package com.sorark.sample.customer;

import com.sorark.raku.ai.report.AiReport;
import com.sorark.raku.ai.tool.AiChart;
import com.sorark.sample.SamplePermissions;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * AI 报告草稿的示例：客户概况（等级、状态的构成与信用额度）。数字由 CustomerStatsTool 的统计查询计算，
 * AI 只负责写说明。客户的邮箱等不放进数据。
 */
@Component
public class CustomerOverviewReport implements AiReport<CustomerOverviewReport.Params> {

    private final CustomerStatsTool stats;

    public CustomerOverviewReport(CustomerStatsTool stats) {
        this.stats = stats;
    }

    /** @param focus 用户想重点看的内容（可省略） */
    public record Params(@Size(max = 500) String focus) {}

    /** 发给 AI 的数据：只有统计结果 */
    public record Data(List<AiChart> charts) {}

    @Override
    public String type() {
        return "customer.overview";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return SamplePermissions.CUSTOMER_VIEW;
    }

    @Override
    public Object data(Params p) {
        return new Data(List.of(
                (AiChart) stats.call(new CustomerStatsTool.Params("level", "count", null, null)),
                (AiChart) stats.call(new CustomerStatsTool.Params("status", "count", null, null)),
                (AiChart) stats.call(new CustomerStatsTool.Params("level", "creditLimit", null, null)),
                (AiChart) stats.call(new CustomerStatsTool.Params("month", "count", null, null))));
    }

    @Override
    public String instructions(Params p) {
        var focus =
                p.focus() == null || p.focus().isBlank() ? "" : "\nThe reader especially wants to know: " + p.focus();
        return """
                Write an overview of the customer base for the sales manager.
                Cover: composition by level and status, how the credit limit is distributed across levels, \
                and the trend of new customers by month. Include the level chart and the monthly chart.
                End with 2-4 points worth checking (for example many inactive customers or concentration).\
                """ + focus;
    }

    @Override
    public String fileName(Params p) {
        return "customer-overview-" + LocalDate.now();
    }
}
