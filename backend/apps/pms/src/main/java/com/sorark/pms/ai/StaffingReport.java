package com.sorark.pms.ai;

import com.sorark.pms.PmsPermissions;
import com.sorark.raku.ai.report.AiReport;
import com.sorark.raku.ai.tool.AiChart;
import com.sorark.raku.ai.tool.AiChart.Series;
import com.sorark.raku.system.RakuSystemProperties;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * AI 报告草稿：人员报告（在籍人数的构成、近 12 个月的入社・退职、BP 的所属会社）。只有人数，没有个人信息。
 * 需要 employee:view。
 */
@Component
public class StaffingReport implements AiReport<StaffingReport.Params> {

    private final StatsSupport stats;
    private final HeadcountStatsTool headcount;
    private final RakuSystemProperties system;
    private final Clock clock;

    StaffingReport(StatsSupport stats, HeadcountStatsTool headcount, RakuSystemProperties system, Clock clock) {
        this.stats = stats;
        this.headcount = headcount;
        this.system = system;
        this.clock = clock;
    }

    /** @param focus 用户想重点看的内容（可省略） */
    public record Params(@Size(max = 500) String focus) {}

    public record Data(
            LocalDate asOf, int headcount, int hiredLast12Months, int retiredLast12Months, List<AiChart> charts) {}

    @Override
    public String type() {
        return "pms.staffing";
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
    public Object data(Params p) {
        var today = LocalDate.now(clock.withZone(system.zone()));
        var charts = new ArrayList<AiChart>();
        for (var groupBy : List.of("type", "dept", "position"))
            charts.add((AiChart) headcount.call(new HeadcountStatsTool.Params(groupBy, today)));

        var jdbc = stats.jdbc();
        int total = jdbc.sql("""
                        select count(*) from employee where deleted_at is null and hire_date <= :today
                          and (retire_date is null or retire_date >= :today)""").param("today", today).query(Integer.class).single();

        // 近 12 个月的入社・退职（按月）
        var first = today.withDayOfMonth(1).minusMonths(11);
        var hires = stats.query(jdbc.sql("""
                        select to_char(hire_date, 'YYYY-MM') as k, count(*) as v from employee
                        where deleted_at is null and hire_date >= :from and hire_date <= :today group by 1""").param("from", first).param("today", today));
        var retires = stats.query(jdbc.sql("""
                        select to_char(retire_date, 'YYYY-MM') as k, count(*) as v from employee
                        where deleted_at is null and retire_date >= :from and retire_date <= :today group by 1""").param("from", first).param("today", today));
        var months = new ArrayList<String>();
        var hireValues = new ArrayList<BigDecimal>();
        var retireValues = new ArrayList<BigDecimal>();
        for (int i = 0; i < 12; i++) {
            var m = first.plusMonths(i).toString().substring(0, 7);
            months.add(m);
            hireValues.add(hires.getOrDefault(m, BigDecimal.ZERO));
            retireValues.add(retires.getOrDefault(m, BigDecimal.ZERO));
        }
        charts.add(AiChart.of(
                stats.msg("ai.report.joinersLeavers"),
                stats.msg("ai.stats.unit.people"),
                months,
                List.of(
                        new Series(stats.msg("ai.report.hired"), hireValues),
                        new Series(stats.msg("ai.report.retired"), retireValues))));

        // BP（协力会社的人员）：按所属会社
        var bp = stats.query(jdbc.sql("""
                        select pt.name as k, count(*) as v from employee e join partner pt on pt.id = e.partner_id
                        where e.deleted_at is null and e.type = 'PARTNER' and e.hire_date <= :today
                          and (e.retire_date is null or e.retire_date >= :today)
                        group by 1 order by 2 desc, 1""").param("today", today));
        charts.add(stats.chart(
                stats.msg("ai.report.bpByCompany"),
                stats.msg("ai.stats.unit.people"),
                stats.msg("ai.stats.headcount"),
                bp,
                null,
                k -> k,
                null));

        return new Data(
                today,
                total,
                hireValues.stream().mapToInt(BigDecimal::intValue).sum(),
                retireValues.stream().mapToInt(BigDecimal::intValue).sum(),
                charts);
    }

    @Override
    public String instructions(Params p) {
        var focus =
                p.focus() == null || p.focus().isBlank() ? "" : "\nThe reader especially wants to know: " + p.focus();
        return """
                Write a staffing report for the management and HR, as of the date in the data. The company is an IT \
                services company that also uses staff from partner companies (BP).
                Sections: 1. Summary (3-5 bullet points); 2. Headcount by employment type, department and position, \
                with the employment type and department charts; 3. Joiners and leavers over the last 12 months, with \
                the chart; 4. BP staff by partner company; 5. Points to check (2-4 items, for example dependence on one \
                partner company or departments with many leavers).
                The data has counts only, no individuals. Use only the numbers in the data.\
                """ + focus;
    }

    @Override
    public String fileName(Params p) {
        return "staffing-report-" + LocalDate.now(clock.withZone(system.zone()));
    }
}
