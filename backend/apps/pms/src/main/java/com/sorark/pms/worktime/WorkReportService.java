package com.sorark.pms.worktime;

import com.sorark.pms.company.CompanyService;
import com.sorark.pms.worktime.WorkReportPdfRenderer.ReportEntry;
import com.sorark.pms.worktime.WorkReportPdfRenderer.Target;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.Objects;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 作業報告書（PDF）。閲覧できる人（本人・worktime:view・worktime:approve）が作業表から作る。
 * 受注明細を指定すると顧客宛て（その明細の作業だけ、宛名は受注の顧客）、指定しないと社内用（その月の全作業）
 */
@Service
@Transactional(readOnly = true)
public class WorkReportService {

    public record Pdf(String filename, byte[] content) {}

    private final WorkTimeService workTimes;
    private final CompanyService company;
    private final WorkReportPdfRenderer renderer;
    private final JdbcClient jdbc;
    private final RakuSystemProperties system;

    public WorkReportService(
            WorkTimeService workTimes,
            CompanyService company,
            WorkReportPdfRenderer renderer,
            JdbcClient jdbc,
            RakuSystemProperties system) {
        this.workTimes = workTimes;
        this.company = company;
        this.renderer = renderer;
        this.jdbc = jdbc;
        this.system = system;
    }

    public Pdf report(UUID workMonthId, UUID orderLineId) {
        var m = workTimes.get(workMonthId);
        var target = orderLineId == null ? null : target(orderLineId);
        var entries = m.entries().stream()
                .filter(e -> orderLineId == null || orderLineId.equals(e.orderLineId()))
                .map(e -> new ReportEntry(
                        e.date(),
                        e.category(),
                        e.orderNumber(),
                        e.item(),
                        e.startTime(),
                        e.endTime(),
                        e.breakMinutes(),
                        e.hours(),
                        e.note()))
                .toList();
        var total = entries.stream()
                .map(ReportEntry::hours)
                .filter(Objects::nonNull)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        var report = new WorkReportPdfRenderer.Report(
                YearMonth.parse(m.month()),
                m.employeeName(),
                target,
                entries,
                total,
                m.status() == WorkMonthState.APPROVED,
                m.approvedByName(),
                m.approvedAt() == null
                        ? null
                        : m.approvedAt().atZone(system.zone()).toLocalDate());
        return new Pdf(WorkReportPdfRenderer.filename(report), renderer.render(report, company.get()));
    }

    /** 顧客宛ての対象（受注明細・受注・顧客） */
    private Target target(UUID orderLineId) {
        return jdbc.sql("""
                        select p.name as partner_name, so.number, so.title, l.item, l.settlement, l.lower_hours, l.upper_hours
                        from sales_order_line l
                                 join sales_order so on so.id = l.order_id and so.deleted_at is null
                                 join partner p on p.id = so.partner_id
                        where l.line_id = :id and l.deleted_at is null
                        """)
                .param("id", orderLineId)
                .query((rs, i) -> {
                    var range = "RANGE".equals(rs.getString("settlement"));
                    return new Target(
                            rs.getString("partner_name"),
                            rs.getString("number"),
                            rs.getString("title"),
                            rs.getString("item"),
                            range ? rs.getBigDecimal("lower_hours") : null,
                            range ? rs.getBigDecimal("upper_hours") : null);
                })
                .optional()
                .orElseThrow(() ->
                        ApiException.badRequest("error.worktimeReportLine").withField("orderLineId"));
    }
}
