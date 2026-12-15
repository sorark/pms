package com.sorark.pms.project;

import com.sorark.pms.PmsPermissions;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.money.Money;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Currency;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * プロジェクトの実績：作業時間（受注明細の作業 + 社内開発・提案の作業）と経費精算（承認済み以降の明細）。
 * 作業時間は作業時間の参照・承認権限、経費は経費の参照・承認・支払権限がある人にだけ返す（ない部分は null）
 */
@Service
@Transactional(readOnly = true)
public class ProjectActualsService {

    private final ProjectRepository repository;
    private final JdbcClient jdbc;

    public ProjectActualsService(ProjectRepository repository, JdbcClient jdbc) {
        this.repository = repository;
        this.jdbc = jdbc;
    }

    /** 作業時間の 1 行（月 × 社員 × 区分 × 承認済みかどうか）。category は order / internal / proposal */
    public record WorkRow(
            String month,
            UUID employeeId,
            String employeeCode,
            String employeeName,
            String category,
            boolean approved,
            BigDecimal hours) {}

    /**
     * 経費・旅費交通費の 1 行（承認済み・経理確認済み・支払済みの申請の明細）。kind は expense / travel、status は
     * approved / confirmed / paid、category は経費の区分（旅費交通費は transport / lodging / per_diem）
     */
    public record ExpenseRow(
            UUID claimId,
            String kind,
            String number,
            String employeeCode,
            String employeeName,
            LocalDate expenseDate,
            String category,
            String description,
            BigDecimal amount,
            String currency,
            String status,
            @Schema(nullable = true) String orderNumber) {}

    public record AmountTotal(String currency, BigDecimal amount) {}

    public record ProjectActuals(
            /** 作業時間（権限がなければ null）、新しい月から */
            @Schema(nullable = true) List<WorkRow> work,
            /** 承認済みの作業時間の合計・未承認の合計（権限がなければ null） */
            @Schema(nullable = true) BigDecimal approvedHours,
            @Schema(nullable = true) BigDecimal pendingHours,
            /** 経費（権限がなければ null）、新しい使用日から */
            @Schema(nullable = true) List<ExpenseRow> expenses,
            /** 経費の合計（通貨別。権限がなければ null） */
            @Schema(nullable = true) List<AmountTotal> expenseTotals) {}

    public ProjectActuals of(UUID projectId) {
        if (!repository.existsById(projectId)) throw ApiException.notFound("error.projectNotFound");
        List<WorkRow> work = null;
        BigDecimal approved = null;
        BigDecimal pending = null;
        if (permitted(PmsPermissions.WORKTIME_VIEW) || permitted(PmsPermissions.WORKTIME_APPROVE)) {
            work = work(projectId);
            approved = sum(work, true);
            pending = sum(work, false);
        }
        List<ExpenseRow> expenses = null;
        List<AmountTotal> totals = null;
        if (permitted(PmsPermissions.EXPENSE_VIEW)
                || permitted(PmsPermissions.EXPENSE_APPROVE)
                || permitted(PmsPermissions.EXPENSE_PAY)) {
            expenses = expenses(projectId);
            var byCurrency = new LinkedHashMap<String, BigDecimal>();
            for (var e : expenses) byCurrency.merge(e.currency(), e.amount(), BigDecimal::add);
            totals = byCurrency.entrySet().stream()
                    .map(x -> new AmountTotal(x.getKey(), Money.scaled(x.getValue(), Currency.getInstance(x.getKey()))))
                    .toList();
        }
        return new ProjectActuals(work, approved, pending, expenses, totals);
    }

    private static BigDecimal sum(List<WorkRow> rows, boolean approved) {
        return rows.stream()
                .filter(r -> r.approved() == approved)
                .map(WorkRow::hours)
                .reduce(BigDecimal.ZERO.setScale(2), BigDecimal::add);
    }

    private List<WorkRow> work(UUID projectId) {
        // 受注明細の作業（受注がこのプロジェクト）と、このプロジェクトを指定した社内開発・提案の作業
        return jdbc.sql("""
                        select wm.month, wm.employee_id, e.code, e.name, we.category,
                               wm.status = 'APPROVED' as approved, sum(we.hours) as hours
                        from work_entry we
                                 join work_month wm on wm.id = we.month_id and wm.deleted_at is null
                                 join employee e on e.id = wm.employee_id
                                 left join sales_order_line l on l.line_id = we.order_line_id and l.deleted_at is null
                                 left join sales_order so on so.id = l.order_id and so.deleted_at is null
                        where we.deleted_at is null
                          and (we.project_id = :projectId or so.project_id = :projectId)
                        group by wm.month, wm.employee_id, e.code, e.name, we.category, wm.status
                        order by wm.month desc, e.code, we.category
                        """)
                .param("projectId", projectId)
                .query((rs, i) -> new WorkRow(
                        YearMonth.from(rs.getObject("month", LocalDate.class)).toString(),
                        rs.getObject("employee_id", UUID.class),
                        rs.getString("code"),
                        rs.getString("name"),
                        rs.getString("category").toLowerCase(Locale.ROOT),
                        rs.getBoolean("approved"),
                        rs.getBigDecimal("hours")))
                .list();
    }

    private List<ExpenseRow> expenses(UUID projectId) {
        return jdbc.sql("""
                        select c.id, c.number, c.kind, e.code, e.name, l.line_date, l.category, l.description, l.amount,
                               c.currency, c.status, so.number as order_number
                        from expense_cost_line l
                                 join expense_claim c on c.id = l.claim_id and c.deleted_at is null
                                 join employee e on e.id = c.employee_id
                                 left join sales_order so on so.id = l.order_id
                        where l.project_id = :projectId
                          and c.status in ('APPROVED', 'CONFIRMED', 'PAID')
                        order by l.line_date desc, c.number
                        """)
                .param("projectId", projectId)
                .query((rs, i) -> {
                    var currency = rs.getString("currency");
                    return new ExpenseRow(
                            rs.getObject("id", UUID.class),
                            rs.getString("kind").toLowerCase(Locale.ROOT),
                            rs.getString("number"),
                            rs.getString("code"),
                            rs.getString("name"),
                            rs.getObject("line_date", LocalDate.class),
                            rs.getString("category").toLowerCase(Locale.ROOT),
                            rs.getString("description"),
                            Money.scaled(rs.getBigDecimal("amount"), Currency.getInstance(currency)),
                            currency,
                            rs.getString("status").toLowerCase(Locale.ROOT),
                            rs.getString("order_number"));
                })
                .list();
    }

    private static boolean permitted(String permission) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null
                && auth.getAuthorities().stream()
                        .anyMatch(a -> permission.equals(a.getAuthority()) || "*".equals(a.getAuthority()));
    }
}
