package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.dept.DeptService;
import com.sorark.raku.ai.tool.AiChart;
import com.sorark.raku.ai.tool.AiChart.Series;
import com.sorark.raku.ai.tool.AiTool;
import com.sorark.raku.system.RakuSystemProperties;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * AI 对话中的作業時間统计：合计时间・受注作业时间（或稼働率）按月推移、按部署、按作業区分。数字全部由 SQL 计算，结果为图表，
 * 没有个人信息。部署为社員现在的部署（含下位部署筛选）。原生 SQL 必须写 deleted_at is null。
 */
@Component
public class WorkTimeStatsTool implements AiTool<WorkTimeStatsTool.Params> {

    private static final int MAX_MONTHS = 36;
    private static final List<String> CATEGORIES = List.of("ORDER", "STANDBY", "TRAINING", "INTERNAL", "OTHER");

    private final StatsSupport stats;
    private final AiLookup lookup;
    private final DeptService depts;
    private final RakuSystemProperties system;
    private final Clock clock;

    WorkTimeStatsTool(
            StatsSupport stats, AiLookup lookup, DeptService depts, RakuSystemProperties system, Clock clock) {
        this.stats = stats;
        this.lookup = lookup;
        this.depts = depts;
        this.system = system;
        this.clock = clock;
    }

    public record Params(
            @JsonPropertyDescription("month (monthly trend, default), dept or category (work category)")
            String groupBy,

            @JsonPropertyDescription(
                    "hours (total hours and order hours, default) or utilization (order hours / total hours, %)."
                            + " category supports hours only")
            String metric,

            @JsonPropertyDescription("First month (yyyy-MM-dd; the month of the date). Default: 11 months before 'to'")
            LocalDate from,

            @JsonPropertyDescription("Last month (yyyy-MM-dd; the month of the date). Default: this month")
            LocalDate to,

            @JsonPropertyDescription("Department code; includes its sub-departments")
            String deptCode,

            @JsonPropertyDescription("true: only approved work sheets. Default false (includes not yet approved)")
            Boolean approvedOnly) {}

    @Override
    public String name() {
        return "worktime_statistics";
    }

    @Override
    public String description() {
        return "Work hours (man-hours) statistics: total hours and order hours (work on sales order lines), or"
                + " utilization (order hours / total hours, %), by month, department (employee's current department)"
                + " or work category (order, standby, training, internal, other). Returns a chart. At most "
                + MAX_MONTHS + " months; for dept only the top 20 by total hours are shown. Includes sheets not yet"
                + " approved unless approvedOnly is true.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.WORKTIME_VIEW;
    }

    @Override
    public Object call(Params p) {
        var groupBy = p.groupBy() == null ? "month" : p.groupBy().strip();
        if (!List.of("month", "dept", "category").contains(groupBy))
            throw new IllegalArgumentException("groupBy must be month, dept or category");
        var metric = p.metric() == null ? "hours" : p.metric().strip();
        if (!List.of("hours", "utilization").contains(metric))
            throw new IllegalArgumentException("metric must be hours or utilization");
        if (groupBy.equals("category") && metric.equals("utilization"))
            throw new IllegalArgumentException("utilization cannot be grouped by category");
        var to = p.to() != null ? YearMonth.from(p.to()) : YearMonth.now(clock.withZone(system.zone()));
        var from = p.from() != null ? YearMonth.from(p.from()) : to.minusMonths(11);
        if (from.isAfter(to)) throw new IllegalArgumentException("from must not be after to");
        if (from.plusMonths(MAX_MONTHS - 1).isBefore(to))
            throw new IllegalArgumentException("At most " + MAX_MONTHS + " months");

        var key = switch (groupBy) {
            case "month" -> "to_char(wm.month, 'YYYY-MM')";
            case "dept" -> "d.name";
            default -> "we.category";
        };
        var sql = new StringBuilder("select " + key + " as k, sum(we.hours) as total,"
                + " sum(case when we.category = 'ORDER' then we.hours else 0 end) as ord"
                + " from work_month wm"
                + " join work_entry we on we.month_id = wm.id and we.deleted_at is null"
                + " join employee e on e.id = wm.employee_id and e.deleted_at is null"
                + " left join dept d on d.id = e.dept_id"
                + " where wm.deleted_at is null and wm.month between :from and :to");
        var params = new HashMap<String, Object>();
        params.put("from", from.atDay(1));
        params.put("to", to.atDay(1));
        var deptId = lookup.dept(p.deptCode());
        if (deptId != null) {
            sql.append(" and e.dept_id in (:depts)");
            params.put("depts", depts.selfAndDescendants(deptId));
        }
        if (Boolean.TRUE.equals(p.approvedOnly())) sql.append(" and wm.status = 'APPROVED'");
        sql.append(" group by 1 order by ").append(groupBy.equals("dept") ? "2 desc, 1" : "1");

        record Agg(BigDecimal total, BigDecimal order) {}
        var data = new LinkedHashMap<String, Agg>();
        stats.jdbc()
                .sql(sql.toString())
                .params(params)
                .query((rs, i) ->
                        data.put(rs.getString("k"), new Agg(rs.getBigDecimal("total"), rs.getBigDecimal("ord"))))
                .list();

        var keys = new ArrayList<String>();
        switch (groupBy) {
            case "month" -> {
                for (var m = from; !m.isAfter(to); m = m.plusMonths(1)) keys.add(m.toString());
            }
            case "category" -> keys.addAll(CATEGORIES);
            default -> data.keySet().stream().limit(AiChart.MAX_CATEGORIES).forEach(keys::add);
        }
        var zero = new Agg(BigDecimal.ZERO, BigDecimal.ZERO);
        var categories = new ArrayList<String>();
        var totals = new ArrayList<BigDecimal>();
        var orders = new ArrayList<BigDecimal>();
        var rates = new ArrayList<BigDecimal>();
        for (var k : keys) {
            var a = data.getOrDefault(k, zero);
            categories.add(label(groupBy, k));
            totals.add(plain(a.total()));
            orders.add(plain(a.order()));
            rates.add(utilization(a.order(), a.total()));
        }
        var title =
                stats.msg(metric.equals("utilization") ? "ai.stats.worktime.utilization" : "ai.stats.worktime.total")
                        + " / " + stats.msg("ai.stats.by." + groupBy) + "（" + from + "〜" + to + "）";
        if (metric.equals("utilization"))
            return AiChart.of(
                    title,
                    stats.msg("ai.stats.unit.percent"),
                    categories,
                    List.of(new Series(stats.msg("ai.stats.worktime.utilization"), rates)));
        if (groupBy.equals("category"))
            return AiChart.of(
                    title,
                    stats.msg("ai.stats.unit.hours"),
                    categories,
                    List.of(new Series(stats.msg("ai.stats.worktime.total"), totals)));
        return AiChart.of(
                title,
                stats.msg("ai.stats.unit.hours"),
                categories,
                List.of(
                        new Series(stats.msg("ai.stats.worktime.total"), totals),
                        new Series(stats.msg("ai.stats.worktime.order"), orders)));
    }

    private String label(String groupBy, String key) {
        if (key == null) return StatsSupport.NONE;
        if (groupBy.equals("category")) return stats.msg("ai.worktime.category." + key.toLowerCase(Locale.ROOT));
        return key;
    }

    /** 受注作業時間 ÷ 合計時間（%、小数 1 位、作業がなければ 0）。WorkTimeService.utilization と同じ計算 */
    private static BigDecimal utilization(BigDecimal order, BigDecimal total) {
        if (total == null || total.signum() == 0) return BigDecimal.ZERO;
        return order.multiply(BigDecimal.valueOf(100)).divide(total, 1, RoundingMode.HALF_UP);
    }

    private static BigDecimal plain(BigDecimal v) {
        var s = v.stripTrailingZeros();
        return s.scale() < 0 ? s.setScale(0) : s;
    }
}
