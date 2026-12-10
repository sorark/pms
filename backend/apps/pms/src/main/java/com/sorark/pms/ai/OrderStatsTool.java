package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.raku.ai.tool.AiChart;
import com.sorark.raku.ai.tool.AiTool;
import com.sorark.raku.core.money.Currencies;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * AI 对话中的受注统计：按状态、契约形态、月、部署、顾客分组，统计件数或受注金额（税抜）。结果为图表。
 * 原生 SQL 不会自动排除已删除的数据，必须写 deleted_at is null。金额只合计默认币种。
 */
@Component
public class OrderStatsTool implements AiTool<OrderStatsTool.Params> {

    private static final List<String> STATUSES = List.of("PROSPECT", "ORDERED", "COMPLETED", "LOST", "CANCELLED");
    private static final List<String> CONTRACT_TYPES = List.of("QUASI_MANDATE", "CONTRACT_WORK", "DISPATCH", "OTHER");

    private final StatsSupport stats;
    private final Currencies currencies;

    OrderStatsTool(StatsSupport stats, Currencies currencies) {
        this.stats = stats;
        this.currencies = currencies;
    }

    public record Params(
            @JsonPropertyDescription("status, contractType, month (month the contract starts), dept or customer")
            String groupBy,

            @JsonPropertyDescription("count (number of orders, default) or amount (total order amount excluding tax)")
            String metric,

            @JsonPropertyDescription("Only orders whose contract period ends on or after this date (yyyy-MM-dd)")
            LocalDate from,

            @JsonPropertyDescription("Only orders whose contract period starts on or before this date (yyyy-MM-dd)")
            LocalDate to,

            @JsonPropertyDescription(
                    "Only this status: prospect, ordered, completed, lost or cancelled. Empty: all statuses")
            String status) {}

    @Override
    public String name() {
        return "order_statistics";
    }

    @Override
    public String description() {
        return "Count sales orders or total their amounts (excluding tax), grouped by status, contract type, start"
                + " month, department or customer. Returns a chart. For dept and customer only the top 20 are shown.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.ORDER_VIEW;
    }

    @Override
    public Object call(Params p) {
        var groupBy = p.groupBy() == null ? "status" : p.groupBy().strip();
        var metric = p.metric() == null ? "count" : p.metric().strip();
        var key = switch (groupBy) {
            case "status" -> "o.status";
            case "contractType" -> "o.contract_type";
            case "month" -> "to_char(o.start_date, 'YYYY-MM')";
            case "dept" -> "d.name";
            case "customer" -> "pt.name";
            default ->
                throw new IllegalArgumentException("groupBy must be status, contractType, month, dept or customer");
        };
        var value = switch (metric) {
            case "count" -> "count(*)";
            case "amount" -> "coalesce(sum(o.amount), 0)";
            default -> throw new IllegalArgumentException("metric must be count or amount");
        };
        var where = new StringBuilder("o.deleted_at is null");
        if (metric.equals("amount")) where.append(" and o.currency = :currency");
        if (p.from() != null) where.append(" and o.end_date >= :from");
        if (p.to() != null) where.append(" and o.start_date <= :to");
        String status = p.status() == null || p.status().isBlank()
                ? null
                : p.status().strip().toUpperCase(Locale.ROOT);
        if (status != null) {
            if (!STATUSES.contains(status))
                throw new IllegalArgumentException("status must be prospect, ordered, completed, lost or cancelled");
            where.append(" and o.status = :status");
        }
        var sql = "select " + key + " as k, " + value + " as v from sales_order o"
                + " left join dept d on d.id = o.dept_id"
                + " left join partner pt on pt.id = o.partner_id"
                + " where " + where + " group by 1 order by "
                + (groupBy.equals("dept") || groupBy.equals("customer") ? "2 desc, 1" : "1");
        var spec = stats.jdbc().sql(sql);
        if (metric.equals("amount"))
            spec = spec.param("currency", currencies.defaultCurrency().getCurrencyCode());
        if (p.from() != null) spec = spec.param("from", p.from());
        if (p.to() != null) spec = spec.param("to", p.to());
        if (status != null) spec = spec.param("status", status);
        var data = stats.query(spec);

        var fixed = switch (groupBy) {
            case "status" -> status == null ? STATUSES : List.of(status);
            case "contractType" -> CONTRACT_TYPES;
            default -> null;
        };
        java.util.function.Function<String, String> label = switch (groupBy) {
            case "status" -> k -> stats.msg("ai.order.status." + k.toLowerCase(Locale.ROOT));
            case "contractType" -> k -> stats.msg("ai.order.contractType." + k.toLowerCase(Locale.ROOT));
            default -> k -> k;
        };
        var metricLabel = stats.msg("ai.stats.order." + metric);
        var unit = metric.equals("count")
                ? stats.msg("ai.stats.unit.orders")
                : currencies.defaultCurrency().getCurrencyCode();
        AiChart chart = stats.chart(
                metricLabel + " / " + stats.msg("ai.stats.by." + groupBy),
                unit,
                metricLabel,
                data,
                fixed,
                label,
                metric.equals("count") ? null : currencies.defaultCurrency());
        return chart;
    }
}
