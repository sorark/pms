package com.sorark.sample.customer;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.raku.ai.tool.AiChart;
import com.sorark.raku.ai.tool.AiChart.Series;
import com.sorark.raku.ai.tool.AiQuery;
import com.sorark.raku.ai.tool.AiTool;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.sample.SamplePermissions;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * AI 对话中的客户统计（示例：预先定义的统计查询，AI 只选择分组方式与指标、填写期间，不写 SQL）。
 * 结果为图表，画面上的图表按数据库的数字显示。原生 SQL 不会自动排除已删除的数据，必须写 deleted_at is null。
 */
@Component
public class CustomerStatsTool implements AiTool<CustomerStatsTool.Params> {

    private final JdbcClient jdbc;
    private final Currencies currencies;
    private final RakuSystemProperties system;
    private final MessageSource messages;

    public CustomerStatsTool(
            JdbcClient jdbc, Currencies currencies, RakuSystemProperties system, MessageSource messages) {
        this.jdbc = jdbc;
        this.currencies = currencies;
        this.system = system;
        this.messages = messages;
    }

    public record Params(
            @JsonPropertyDescription("level, status, or month (month the customer was created)")
            String groupBy,

            @JsonPropertyDescription("count (number of customers, default) or creditLimit (total credit limit)")
            String metric,

            @JsonPropertyDescription("Only customers created on or after this date (yyyy-MM-dd)")
            LocalDate from,

            @JsonPropertyDescription("Only customers created on or before this date (yyyy-MM-dd)")
            LocalDate to) {}

    @Override
    public String name() {
        return "customer_statistics";
    }

    @Override
    public String description() {
        return "Count customers or total their credit limits, grouped by level, status or creation month."
                + " Returns a chart.";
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
    public Object call(Params p) {
        return stats(p);
    }

    /** 统计图表（报告草稿也用） */
    public AiChart chart(Params p) {
        return stats(p).chart();
    }

    private Result stats(Params p) {
        var groupBy = p.groupBy() == null ? "level" : p.groupBy().strip().toLowerCase(Locale.ROOT);
        var metric = p.metric() == null ? "count" : p.metric().strip();
        var key = switch (groupBy) {
            case "level" -> "level";
            case "status" -> "status";
            // 月份按业务时区（日本）换算，不依赖数据库的时区
            case "month" -> "to_char(created_at at time zone :zone, 'YYYY-MM')";
            default -> throw new IllegalArgumentException("groupBy must be level, status or month");
        };
        var value = switch (metric) {
            case "count" -> "count(*)";
            case "creditLimit" -> "coalesce(sum(credit_limit), 0)";
            default -> throw new IllegalArgumentException("metric must be count or creditLimit");
        };
        var zone = system.zone();
        var where = new StringBuilder("deleted_at is null");
        // 金额只合计同一币种（默认币种）
        if (metric.equals("creditLimit")) where.append(" and currency = :currency");
        if (p.from() != null) where.append(" and created_at >= :from");
        if (p.to() != null) where.append(" and created_at < :to");
        var sql = "select " + key + " as k, " + value + " as v from customer where " + where + " group by 1 order by 1";
        var query = jdbc.sql(sql);
        if (sql.contains(":zone")) query = query.param("zone", zone.getId());
        if (metric.equals("creditLimit"))
            query = query.param("currency", currencies.defaultCurrency().getCurrencyCode());
        if (p.from() != null)
            query = query.param("from", p.from().atStartOfDay(zone).toOffsetDateTime());
        if (p.to() != null)
            query = query.param("to", p.to().plusDays(1).atStartOfDay(zone).toOffsetDateTime());
        var rows = new LinkedHashMap<String, BigDecimal>();
        query.query((rs, i) -> rows.put(rs.getString("k"), rs.getBigDecimal("v")))
                .list();

        var categories = new ArrayList<String>();
        var values = new ArrayList<BigDecimal>();
        if (groupBy.equals("month")) {
            categories.addAll(rows.keySet());
            values.addAll(rows.values());
        } else {
            // 等级、状态按定义的顺序，没有数据的为 0
            var codes = groupBy.equals("level")
                    ? List.of(CustomerLevel.values()).stream().map(Enum::name).toList()
                    : List.of(CustomerStatus.values()).stream().map(Enum::name).toList();
            for (var code : codes) {
                categories.add(msg("customer." + groupBy + "." + code.toLowerCase(Locale.ROOT)));
                values.add(rows.getOrDefault(code, BigDecimal.ZERO));
            }
        }
        var metricLabel = msg("customer.stats." + metric);
        var title = metricLabel + " / " + msg("customer.stats.by." + groupBy);
        var unit = metric.equals("count")
                ? msg("customer.stats.unit")
                : currencies.defaultCurrency().getCurrencyCode();
        // 执行的 SQL 显示在回答下方（不发给 AI），用户可以确认数字的来源
        return new Result(
                AiChart.of(title, unit, categories, List.of(new Series(metricLabel, values))), new AiQuery(title, sql));
    }

    public record Result(AiChart chart, AiQuery query) {}

    private String msg(String key) {
        return messages.getMessage(key, null, key, LocaleContextHolder.getLocale());
    }
}
