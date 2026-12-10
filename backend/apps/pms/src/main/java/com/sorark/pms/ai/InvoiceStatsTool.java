package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.raku.ai.tool.AiTool;
import com.sorark.raku.core.money.Currencies;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * AI 对话中的请求书统计：按请求月、状态、顾客分组，统计件数、请求金额（含税）或未入金余额。结果为图表。
 * 金额与余额只合计默认币种；默认只统计已确认（issued）的请求书（按状态分组时全部状态）。
 */
@Component
public class InvoiceStatsTool implements AiTool<InvoiceStatsTool.Params> {

    private static final List<String> STATUSES = List.of("DRAFT", "ISSUED", "CANCELLED");

    private final StatsSupport stats;
    private final Currencies currencies;

    InvoiceStatsTool(StatsSupport stats, Currencies currencies) {
        this.stats = stats;
        this.currencies = currencies;
    }

    public record Params(
            @JsonPropertyDescription("month (billing month, default), status or customer")
            String groupBy,

            @JsonPropertyDescription(
                    "total (invoice amount including tax, default), count (number of invoices) or balance (unpaid amount)")
            String metric,

            @JsonPropertyDescription("Only billing months on or after this date (yyyy-MM-dd; the month of the date)")
            LocalDate from,

            @JsonPropertyDescription("Only billing months on or before this date (yyyy-MM-dd; the month of the date)")
            LocalDate to) {}

    @Override
    public String name() {
        return "invoice_statistics";
    }

    @Override
    public String description() {
        return "Total issued invoice amounts (including tax), count invoices or total the unpaid balance, grouped by"
                + " billing month, status or customer. Returns a chart. For customer only the top 20 are shown.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.INVOICE_VIEW;
    }

    @Override
    public Object call(Params p) {
        var groupBy = p.groupBy() == null ? "month" : p.groupBy().strip();
        var metric = p.metric() == null ? "total" : p.metric().strip();
        var key = switch (groupBy) {
            case "month" -> "to_char(i.billing_month, 'YYYY-MM')";
            case "status" -> "i.status";
            case "customer" -> "pt.name";
            default -> throw new IllegalArgumentException("groupBy must be month, status or customer");
        };
        var value = switch (metric) {
            case "total" -> "coalesce(sum(i.total), 0)";
            case "count" -> "count(*)";
            case "balance" -> "coalesce(sum(i.total - i.paid_amount), 0)";
            default -> throw new IllegalArgumentException("metric must be total, count or balance");
        };
        var where = new StringBuilder("i.deleted_at is null");
        // 状态分组时看全部状态；其他分组只统计已确认的（下書き・取消不是实际的请求）
        if (!groupBy.equals("status")) where.append(" and i.status = 'ISSUED'");
        if (!metric.equals("count")) where.append(" and i.currency = :currency");
        if (p.from() != null) where.append(" and i.billing_month >= :from");
        if (p.to() != null) where.append(" and i.billing_month <= :to");
        var sql = "select " + key + " as k, " + value + " as v from invoice i"
                + " left join partner pt on pt.id = i.partner_id"
                + " where " + where + " group by 1 order by "
                + (groupBy.equals("customer") ? "2 desc, 1" : "1");
        var spec = stats.jdbc().sql(sql);
        if (!metric.equals("count"))
            spec = spec.param("currency", currencies.defaultCurrency().getCurrencyCode());
        if (p.from() != null) spec = spec.param("from", p.from().withDayOfMonth(1));
        if (p.to() != null) spec = spec.param("to", p.to().withDayOfMonth(1));
        var data = stats.query(spec);

        var metricLabel = stats.msg("ai.stats.invoice." + metric);
        var unit = metric.equals("count")
                ? stats.msg("ai.stats.unit.invoices")
                : currencies.defaultCurrency().getCurrencyCode();
        java.util.function.Function<String, String> label =
                groupBy.equals("status") ? k -> stats.msg("ai.invoice.status." + k.toLowerCase(Locale.ROOT)) : k -> k;
        return stats.chart(
                metricLabel + " / " + stats.msg("ai.stats.by." + groupBy),
                unit,
                metricLabel,
                data,
                groupBy.equals("status") ? STATUSES : null,
                label,
                metric.equals("count") ? null : currencies.defaultCurrency());
    }
}
