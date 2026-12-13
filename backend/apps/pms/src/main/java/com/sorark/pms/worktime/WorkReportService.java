package com.sorark.pms.worktime;

import com.sorark.pms.company.CompanyService;
import com.sorark.pms.worktime.WorkReportPdfRenderer.ReportDay;
import com.sorark.pms.worktime.WorkReportPdfRenderer.ReportEntry;
import com.sorark.pms.worktime.WorkReportPdfRenderer.Target;
import com.sorark.pms.worktime.WorkTimeDtos.WorkEntryResponse;
import com.sorark.pms.worktime.WorkTimeDtos.WorkHoliday;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 作業報告書（PDF）。閲覧できる人（本人・worktime:view・worktime:approve）が作業表から作る。
 * 受注明細を指定すると顧客宛て（その明細の作業だけ、宛名は受注の顧客）、指定しないと社内用（その月の全作業）。
 * 画面と同じく、その月の毎日を 1 行ずつ並べ、休暇は「休暇」列に出す（顧客宛てにも、作業のない理由として出す）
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
        var holidays =
                m.holidays().stream().collect(Collectors.toMap(WorkHoliday::date, WorkHoliday::name, (x, y) -> x));
        var month = YearMonth.parse(m.month());
        var days = month.atDay(1)
                .datesUntil(month.atEndOfMonth().plusDays(1))
                .map(date -> {
                    var ofDay = m.entries().stream()
                            .filter(e -> e.date().equals(date))
                            .toList();
                    var leave = ofDay.stream()
                            .filter(e -> e.category().isLeave())
                            .findFirst()
                            .orElse(null);
                    var works = ofDay.stream()
                            .filter(e -> !e.category().isLeave())
                            .filter(e -> orderLineId == null || orderLineId.equals(e.orderLineId()))
                            .map(WorkReportService::entry)
                            .toList();
                    return new ReportDay(
                            date,
                            holidays.get(date),
                            leave == null ? null : leave.category(),
                            leave == null ? null : leave.note(),
                            works);
                })
                .toList();
        var works = days.stream().flatMap(d -> d.works().stream()).toList();
        var total = works.stream().map(ReportEntry::hours).reduce(BigDecimal.ZERO, BigDecimal::add);
        var overtime = works.stream().map(ReportEntry::overtimeHours).reduce(BigDecimal.ZERO, BigDecimal::add);
        var holiday = works.stream().map(ReportEntry::holidayHours).reduce(BigDecimal.ZERO, BigDecimal::add);
        var report = new WorkReportPdfRenderer.Report(
                month,
                m.employeeName(),
                target,
                days,
                total,
                overtime,
                holiday,
                m.status() == WorkMonthState.APPROVED,
                m.approvedByName(),
                m.approvedAt() == null
                        ? null
                        : m.approvedAt().atZone(system.zone()).toLocalDate());
        return new Pdf(WorkReportPdfRenderer.filename(report), renderer.render(report, company.get()));
    }

    private static ReportEntry entry(WorkEntryResponse e) {
        return new ReportEntry(
                e.category(),
                e.orderNumber(),
                e.item(),
                e.startTime(),
                e.endTime(),
                e.breakMinutes(),
                e.hours(),
                e.overtimeHours(),
                e.holidayHours(),
                e.note());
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
