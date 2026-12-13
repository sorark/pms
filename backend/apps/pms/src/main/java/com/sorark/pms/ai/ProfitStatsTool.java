package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.profit.ProfitDtos.ProfitAmounts;
import com.sorark.pms.profit.ProfitDtos.ProfitQuery;
import com.sorark.pms.profit.ProfitService;
import com.sorark.raku.ai.tool.AiChart;
import com.sorark.raku.ai.tool.AiChart.Series;
import com.sorark.raku.ai.tool.AiTool;
import com.sorark.raku.core.money.Currencies;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * AI 对话中的月度粗利：売上（确定请求书的税抜金额）、原価（确定仕入的税抜金额）、粗利，按对象月 / 部署 / 受注。结果为图表。
 * 数字由 {@link ProfitService}（与画面相同的聚合 SQL）计算，只取默认币种。
 */
@Component
public class ProfitStatsTool implements AiTool<ProfitStatsTool.Params> {

    private static final int MAX_ROWS = 20;

    private final ProfitService profits;
    private final AiLookup lookup;
    private final StatsSupport stats;
    private final Currencies currencies;

    ProfitStatsTool(ProfitService profits, AiLookup lookup, StatsSupport stats, Currencies currencies) {
        this.profits = profits;
        this.lookup = lookup;
        this.stats = stats;
        this.currencies = currencies;
    }

    public record Params(
            @JsonPropertyDescription("month (billing month trend, default), dept or order (sales order)")
            String groupBy,

            @JsonPropertyDescription(
                    "First billing month (yyyy-MM-dd; the month of the date). Default: 11 months before 'to'")
            LocalDate from,

            @JsonPropertyDescription("Last billing month (yyyy-MM-dd; the month of the date). Default: this month")
            LocalDate to,

            @JsonPropertyDescription("Department code; includes its sub-departments")
            String deptCode) {}

    @Override
    public String name() {
        return "profit_statistics";
    }

    @Override
    public String description() {
        return "Monthly gross profit: sales (issued invoices excluding tax), cost (confirmed supplier bills excluding"
                + " tax) and gross profit, by billing month, department or sales order. Returns a chart with the three"
                + " series. At most 36 months. For dept and order only the top 20 by profit are shown.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.PROFIT_VIEW;
    }

    @Override
    public Object call(Params p) {
        var groupBy = p.groupBy() == null ? "month" : p.groupBy().strip();
        if (!List.of("month", "dept", "order").contains(groupBy))
            throw new IllegalArgumentException("groupBy must be month, dept or order");
        UUID deptId = p.deptCode() == null || p.deptCode().isBlank() ? null : lookup.dept(p.deptCode());
        var query = new ProfitQuery(
                p.from() == null ? null : YearMonth.from(p.from()).toString(),
                p.to() == null ? null : YearMonth.from(p.to()).toString(),
                groupBy.equals("order") ? "order" : "dept",
                deptId,
                null);
        var summary = profits.summary(query);
        var currency = currencies.defaultCurrency();
        var categories = new ArrayList<String>();
        var amounts = new ArrayList<ProfitAmounts>();
        if (groupBy.equals("month")) {
            summary.months().stream().filter(m -> m.currency().equals(currency)).forEach(m -> {
                categories.add(m.month());
                amounts.add(m.amounts());
            });
        } else {
            summary.rows().stream()
                    .filter(r -> r.currency().equals(currency))
                    .limit(MAX_ROWS)
                    .forEach(r -> {
                        categories.add(
                                r.code() == null
                                        ? StatsSupport.NONE
                                        : groupBy.equals("order") ? r.code() + " " + r.name() : r.name());
                        amounts.add(r.amounts());
                    });
        }
        return AiChart.of(
                stats.msg("ai.stats.profit") + " / " + stats.msg("ai.stats.by." + groupBy) + "（" + summary.from() + "〜"
                        + summary.to() + "）",
                currency.getCurrencyCode(),
                categories,
                List.of(
                        series(stats.msg("ai.stats.profit.sales"), amounts, ProfitAmounts::sales),
                        series(stats.msg("ai.stats.profit.cost"), amounts, ProfitAmounts::cost),
                        series(stats.msg("ai.stats.profit.profit"), amounts, ProfitAmounts::profit)));
    }

    private static Series series(
            String name, List<ProfitAmounts> list, java.util.function.Function<ProfitAmounts, BigDecimal> f) {
        return new Series(name, list.stream().map(f).toList());
    }
}
