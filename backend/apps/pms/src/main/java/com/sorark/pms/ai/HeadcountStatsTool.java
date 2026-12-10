package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.raku.ai.tool.AiTool;
import com.sorark.raku.system.RakuSystemProperties;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import org.springframework.stereotype.Component;

/**
 * AI 对话中的人数统计：某一天在籍的社員数，按种别、部署、役職、入社年分组。结果为图表，只有人数（没有个人信息）。
 * 原生 SQL 不会自动排除已删除的数据，必须写 deleted_at is null。日期按业务时区。
 */
@Component
public class HeadcountStatsTool implements AiTool<HeadcountStatsTool.Params> {

    private static final List<String> TYPES = List.of("REGULAR", "CONTRACT", "FREELANCE", "PARTNER");

    private final StatsSupport stats;
    private final RakuSystemProperties system;
    private final Clock clock;

    HeadcountStatsTool(StatsSupport stats, RakuSystemProperties system, Clock clock) {
        this.stats = stats;
        this.system = system;
        this.clock = clock;
    }

    public record Params(
            @JsonPropertyDescription("type (employment type, default), dept, position or hireYear")
            String groupBy,

            @JsonPropertyDescription("Count employees on this date (yyyy-MM-dd). Default: today")
            LocalDate asOf) {}

    @Override
    public String name() {
        return "headcount_statistics";
    }

    @Override
    public String description() {
        return "Count employees on a date (hired and not yet retired), grouped by employment type, department,"
                + " position or hire year. Returns a chart. Includes BP staff of partner companies (type partner).";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.EMPLOYEE_VIEW;
    }

    @Override
    public Object call(Params p) {
        var groupBy = p.groupBy() == null ? "type" : p.groupBy().strip();
        var key = switch (groupBy) {
            case "type" -> "e.type";
            case "dept" -> "d.name";
            case "position" -> "ps.name";
            case "hireYear" -> "to_char(e.hire_date, 'YYYY')";
            default -> throw new IllegalArgumentException("groupBy must be type, dept, position or hireYear");
        };
        var asOf = p.asOf() != null ? p.asOf() : LocalDate.now(clock.withZone(system.zone()));
        var sql = "select " + key + " as k, count(*) as v from employee e"
                + " left join dept d on d.id = e.dept_id"
                + " left join job_position ps on ps.id = e.position_id"
                + " where e.deleted_at is null and e.hire_date <= :asOf"
                + " and (e.retire_date is null or e.retire_date >= :asOf)"
                + " group by 1 order by " + (groupBy.equals("dept") || groupBy.equals("position") ? "2 desc, 1" : "1");
        var data = stats.query(stats.jdbc().sql(sql).param("asOf", asOf));
        java.util.function.Function<String, String> label =
                groupBy.equals("type") ? k -> stats.msg("ai.employee.type." + k.toLowerCase(Locale.ROOT)) : k -> k;
        var metricLabel = stats.msg("ai.stats.headcount");
        return stats.chart(
                metricLabel + " / " + stats.msg("ai.stats.by." + groupBy) + " (" + asOf + ")",
                stats.msg("ai.stats.unit.people"),
                metricLabel,
                data,
                groupBy.equals("type") ? TYPES : null,
                label,
                null);
    }
}
