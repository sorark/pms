package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.worktime.WorkMonthState;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthQuery;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthResponse;
import com.sorark.pms.worktime.WorkTimeService;
import com.sorark.raku.ai.action.AiActionService;
import com.sorark.raku.ai.tool.AiSensitive;
import com.sorark.raku.ai.tool.AiTool;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * AI 对话中查询作業時間（工数）。与画面一致：登录即可查自己的作業表；worktime:view / worktime:approve 可查全员（一览）与他人。
 * 社員姓名发送代号；作業内容（备注）不放进结果（可能含个人的事情），只给作業区分・受注明细别的合计时间。
 */
@Component
public class WorkTimeAiTool implements AiTool<WorkTimeAiTool.Params> {

    private final WorkTimeService workTimes;
    private final AiLookup lookup;
    private final RakuSystemProperties system;
    private final Clock clock;

    WorkTimeAiTool(WorkTimeService workTimes, AiLookup lookup, RakuSystemProperties system, Clock clock) {
        this.workTimes = workTimes;
        this.lookup = lookup;
        this.system = system;
        this.clock = clock;
    }

    public record Params(
            @JsonPropertyDescription("Target month (yyyy-MM). Default: this month")
            String month,

            @JsonPropertyDescription(
                    "Employee code: returns that employee's work sheet with hours per sales order line and work"
                            + " category. Omit (and omit the other filters) to get your own sheet when you are not"
                            + " allowed to see the list")
            String employeeCode,

            @JsonPropertyDescription("Department code; includes its sub-departments (list only)")
            String deptCode,

            @JsonPropertyDescription(
                    "open (not submitted), pending (waiting for approval), returned (sent back) or approved (list"
                            + " only)")
            String status,

            @JsonPropertyDescription("Part of the employee code, name or kana (list only)")
            String keyword) {}

    /** 一覧の一行（社員 × 対象月） */
    public record Row(
            String link,
            String employeeCode,
            @AiSensitive(AiSensitive.Kind.NAME) String employeeName,
            String employeeType,
            String deptName,
            String status,
            BigDecimal totalHours,
            BigDecimal orderHours,
            BigDecimal utilizationPercent,
            int days) {}

    /** 作業対象ごとの合計（受注明細は番号・品目、それ以外は作業区分） */
    public record Target(String category, String orderNumber, String item, BigDecimal hours) {}

    public record Sheet(
            String link,
            String employeeCode,
            @AiSensitive(AiSensitive.Kind.NAME) String employeeName,
            String month,
            String status,
            BigDecimal totalHours,
            BigDecimal orderHours,
            BigDecimal utilizationPercent,
            int days,
            List<Target> targets) {}

    public record Result(String month, long total, List<Row> rows, Sheet sheet) {}

    @Override
    public String name() {
        return "search_work_times";
    }

    @Override
    public String description() {
        return "Monthly work hours (man-hours) of employees, including BP staff. Without employeeCode: the list of"
                + " employees for a month with status (open = not submitted, pending, returned, approved), total hours,"
                + " order hours and utilization (order hours / total hours, %); at most " + AiLookup.MAX_ROWS
                + " rows and the total count. With employeeCode: that employee's sheet with hours per sales order"
                + " line / work category. Users without the list permission only get their own sheet.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    /** 本人の作業表は権限不要（範囲は call の中で判定） */
    @Override
    public String permission() {
        return null;
    }

    @Override
    public Object call(Params p) {
        var month = month(p.month());
        var employeeId = lookup.employee(p.employeeCode());
        if (!canViewAll()) {
            if (AiLookup.blank(p.deptCode()) != null
                    || AiLookup.blank(p.status()) != null
                    || AiLookup.blank(p.keyword()) != null)
                throw new IllegalArgumentException("You can only see your own work hours (no list permission)");
            var mine = mine(month);
            if (employeeId != null && !employeeId.equals(mine.employeeId()))
                throw new IllegalArgumentException("You can only see your own work hours (no list permission)");
            return new Result(month, 1, List.of(), sheet(mine, "/worktime?month=" + month));
        }
        if (employeeId != null) {
            var sheet = workTimes.get(employeeId, month);
            return new Result(month, 1, List.of(), sheet(sheet, "/worktimes/" + employeeId + "?month=" + month));
        }
        var status = AiLookup.blank(p.status());
        if (status != null) {
            try {
                WorkMonthState.from(status);
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("status must be open, pending, returned or approved");
            }
        }
        var page = workTimes.list(new WorkMonthQuery(
                1, AiLookup.MAX_ROWS, month, lookup.dept(p.deptCode()), status, AiLookup.blank(p.keyword())));
        var rows = page.list().stream()
                .map(r -> new Row(
                        "/worktimes/" + r.employeeId() + "?month=" + month,
                        r.employeeCode(),
                        r.employeeName(),
                        r.employeeType().name().toLowerCase(Locale.ROOT),
                        r.deptName(),
                        r.status().value(),
                        plain(r.totalHours()),
                        plain(r.orderHours()),
                        r.utilization(),
                        r.days()))
                .toList();
        return new Result(month, page.total(), rows, null);
    }

    private WorkMonthResponse mine(String month) {
        try {
            return workTimes.mine(month);
        } catch (ApiException e) {
            throw new IllegalArgumentException("You are not registered as an employee, so you have no work hours");
        }
    }

    private static Sheet sheet(WorkMonthResponse m, String link) {
        var targets = new LinkedHashMap<String, Target>();
        for (var e : m.entries()) {
            var category = e.category().name().toLowerCase(Locale.ROOT);
            var key = e.orderLineId() != null ? e.orderLineId().toString() : category;
            targets.merge(
                    key,
                    new Target(category, e.orderNumber(), e.item(), e.hours()),
                    (a, b) -> new Target(
                            a.category(), a.orderNumber(), a.item(), a.hours().add(b.hours())));
        }
        return new Sheet(
                link,
                m.employeeCode(),
                m.employeeName(),
                m.month(),
                m.status().value(),
                plain(m.totalHours()),
                plain(m.orderHours()),
                m.utilization(),
                m.days(),
                targets.values().stream()
                        .map(t -> new Target(t.category(), t.orderNumber(), t.item(), plain(t.hours())))
                        .toList());
    }

    /** 省略時は今月（業務時区） */
    private String month(String value) {
        var v = AiLookup.blank(value);
        if (v == null) return YearMonth.now(clock.withZone(system.zone())).toString();
        try {
            return YearMonth.parse(v.length() > 7 ? v.substring(0, 7) : v).toString();
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("month must be yyyy-MM: " + v);
        }
    }

    private static boolean canViewAll() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return AiActionService.permitted(PmsPermissions.WORKTIME_VIEW, auth)
                || AiActionService.permitted(PmsPermissions.WORKTIME_APPROVE, auth);
    }

    private static BigDecimal plain(BigDecimal v) {
        return v == null ? null : v.stripTrailingZeros().scale() < 0 ? v.setScale(0) : v.stripTrailingZeros();
    }
}
