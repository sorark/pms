package com.sorark.pms.project;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.error.OptimisticLock;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Currency;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.BiConsumer;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * プロジェクトの予算と実績（月度粗利と同じく確定したものだけ）。
 *
 * <ul>
 *   <li>売上：プロジェクトの受注の確定した請求書（税抜）
 *   <li>外注費：プロジェクトの受注に紐づく発注の確定した仕入（税抜）
 *   <li>経費：プロジェクトの経費明細のうち経理確認済み・支払済み（税込、使用日の月）
 *   <li>労務費：承認済みの作業時間 × その月に適用される社員の原価単価（正社員・契約社員。BP・個人事業主は外注費）
 * </ul>
 *
 * 金額は予算の通貨（未設定は既定の通貨）のものだけを集計する（換算しない）
 */
@Service
@Transactional(readOnly = true)
public class ProjectBudgetService {

    private final ProjectRepository repository;
    private final JdbcClient jdbc;
    private final Currencies currencies;

    public ProjectBudgetService(ProjectRepository repository, JdbcClient jdbc, Currencies currencies) {
        this.repository = repository;
        this.jdbc = jdbc;
        this.currencies = currencies;
    }

    /** 予算の設定。金額・工数とも空にできる（未設定） */
    public record ProjectBudgetRequest(
            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal sales,

            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 13, fraction = 2, message = "{validation.amount}")
            BigDecimal cost,

            @Schema(nullable = true)
            @DecimalMin(value = "0", message = "{validation.range}")
            @Digits(integer = 7, fraction = 2, message = "{validation.range}")
            BigDecimal hours,

            @Schema(nullable = true) Currency currency,
            /** プロジェクトの版本号（乐观锁） */
            Long version) {}

    /** 実績の内訳（月別・合計で共通）。cost = 外注費 + 経費 + 労務費、profit = sales − cost */
    public record Actual(
            BigDecimal sales,
            BigDecimal purchaseCost,
            BigDecimal expenseCost,
            BigDecimal laborCost,
            BigDecimal cost,
            BigDecimal profit,
            /** 承認済みの作業時間（BP・個人事業主を含む） */
            BigDecimal hours) {}

    public record MonthActual(String month, Actual actual) {}

    public record ProjectBudget(
            /** プロジェクトの版本号（予算の更新で使う） */
            long version,
            Currency currency,
            @Schema(nullable = true) BigDecimal budgetSales,
            @Schema(nullable = true) BigDecimal budgetCost,
            /** 予算の粗利（売上・原価がともに設定されているとき） */
            @Schema(nullable = true) BigDecimal budgetProfit,
            @Schema(nullable = true) BigDecimal budgetHours,
            Actual actual,
            /** 予算に対する実績の割合（%、小数 1 位。予算が未設定・0 のときは null） */
            @Schema(nullable = true) BigDecimal salesRate,
            @Schema(nullable = true) BigDecimal costRate,
            @Schema(nullable = true) BigDecimal hoursRate,
            /** 原価単価が登録されていない正社員・契約社員の承認済み時間（労務費に含まれない） */
            BigDecimal unratedHours,
            /** 月別の実績（古い月から） */
            List<MonthActual> months) {}

    public ProjectBudget of(UUID projectId) {
        var p = find(projectId);
        var currency = p.getBudgetCurrency() != null ? p.getBudgetCurrency() : currencies.defaultCurrency();
        var months = new TreeMap<LocalDate, Acc>();
        sum(months, "sales", """
                select i.billing_month as month, sum(i.subtotal) as amount
                from invoice i join sales_order so on so.id = i.order_id
                where i.status = 'ISSUED' and i.deleted_at is null and i.currency = :currency
                  and so.project_id = :projectId
                group by i.billing_month""", projectId, currency, (a, v) -> a.sales = a.sales.add(v));
        sum(months, "purchase", """
                select b.billing_month as month, sum(b.subtotal) as amount
                from supplier_bill b
                         join purchase_order po on po.id = b.purchase_order_id
                         join sales_order so on so.id = po.sales_order_id
                where b.status = 'CONFIRMED' and b.deleted_at is null and b.currency = :currency
                  and so.project_id = :projectId
                group by b.billing_month""", projectId, currency, (a, v) -> a.purchase = a.purchase.add(v));
        sum(months, "expense", """
                select date_trunc('month', l.expense_date)::date as month, sum(l.amount) as amount
                from expense_line l join expense_claim c on c.id = l.claim_id
                where c.status in ('CONFIRMED', 'PAID') and c.deleted_at is null and l.deleted_at is null
                  and c.currency = :currency and l.project_id = :projectId
                group by 1""", projectId, currency, (a, v) -> a.expense = a.expense.add(v));
        var unrated = BigDecimal.ZERO;
        // 受注明細の作業（受注がこのプロジェクト）と、このプロジェクトを指定した社内開発・提案の作業（承認済みの月だけ）
        var work = jdbc.sql("""
                        with work as (
                            select wm.month, wm.employee_id, sum(we.hours) as hours
                            from work_entry we
                                     join work_month wm on wm.id = we.month_id and wm.deleted_at is null
                                     left join sales_order_line l on l.line_id = we.order_line_id and l.deleted_at is null
                                     left join sales_order so on so.id = l.order_id and so.deleted_at is null
                            where we.deleted_at is null and wm.status = 'APPROVED'
                              and (we.project_id = :projectId or so.project_id = :projectId)
                            group by wm.month, wm.employee_id
                        )
                        select w.month, w.hours, e.type in ('REGULAR', 'CONTRACT') as employed, r.hourly_rate
                        from work w
                                 join employee e on e.id = w.employee_id
                                 left join lateral (
                            select hourly_rate from employee_cost_rate r
                            where r.employee_id = w.employee_id and r.start_month <= w.month
                              and r.deleted_at is null and r.currency = :currency
                            order by r.start_month desc limit 1) r on true
                        """)
                .param("projectId", projectId)
                .param("currency", currency.getCurrencyCode())
                .query((rs, i) -> new WorkRow(
                        rs.getObject("month", LocalDate.class),
                        rs.getBigDecimal("hours"),
                        rs.getBoolean("employed"),
                        rs.getBigDecimal("hourly_rate")))
                .list();
        for (var w : work) {
            var a = months.computeIfAbsent(w.month(), m -> new Acc());
            a.hours = a.hours.add(w.hours());
            if (!w.employed()) continue;
            if (w.rate() == null) unrated = unrated.add(w.hours());
            else a.labor = a.labor.add(w.hours().multiply(w.rate()));
        }

        var total = new Acc();
        var list = new ArrayList<MonthActual>();
        for (var e : months.entrySet()) {
            var a = e.getValue();
            // 労務費は月ごとに通貨の桁で四捨五入する（合計は月の合計）
            a.labor = a.labor.setScale(Money.digits(currency), RoundingMode.HALF_UP);
            total.add(a);
            list.add(new MonthActual(YearMonth.from(e.getKey()).toString(), a.toActual(currency)));
        }
        var budgetProfit = p.getBudgetSales() != null && p.getBudgetCost() != null
                ? Money.scaled(p.getBudgetSales().subtract(p.getBudgetCost()), currency)
                : null;
        var actual = total.toActual(currency);
        return new ProjectBudget(
                p.getVersion(),
                currency,
                scaled(p.getBudgetSales(), currency),
                scaled(p.getBudgetCost(), currency),
                budgetProfit,
                hours(p.getBudgetHours()),
                actual,
                rate(actual.sales(), p.getBudgetSales()),
                rate(actual.cost(), p.getBudgetCost()),
                rate(actual.hours(), p.getBudgetHours()),
                hours(unrated),
                list);
    }

    @Transactional
    public ProjectBudget update(UUID projectId, ProjectBudgetRequest r) {
        var p = find(projectId);
        OptimisticLock.check(r.version(), p.getVersion());
        var currency = currencies.resolve(r.currency());
        if (r.sales() != null) Money.requireScale(r.sales(), currency);
        if (r.cost() != null) Money.requireScale(r.cost(), currency);
        p.updateBudget(r.sales(), r.cost(), r.hours(), currency);
        repository.flush();
        return of(projectId);
    }

    private record WorkRow(LocalDate month, BigDecimal hours, boolean employed, BigDecimal rate) {}

    /** 月別の集計値（金額は通貨の桁に揃える前の値） */
    private static final class Acc {
        BigDecimal sales = BigDecimal.ZERO;
        BigDecimal purchase = BigDecimal.ZERO;
        BigDecimal expense = BigDecimal.ZERO;
        BigDecimal labor = BigDecimal.ZERO;
        BigDecimal hours = BigDecimal.ZERO;

        void add(Acc o) {
            sales = sales.add(o.sales);
            purchase = purchase.add(o.purchase);
            expense = expense.add(o.expense);
            labor = labor.add(o.labor);
            hours = hours.add(o.hours);
        }

        Actual toActual(Currency c) {
            var cost = purchase.add(expense).add(labor);
            return new Actual(
                    Money.scaled(sales, c),
                    Money.scaled(purchase, c),
                    Money.scaled(expense, c),
                    Money.scaled(labor, c),
                    Money.scaled(cost, c),
                    Money.scaled(sales.subtract(cost), c),
                    hours(hours));
        }
    }

    private void sum(
            Map<LocalDate, Acc> months,
            String name,
            String sql,
            UUID projectId,
            Currency currency,
            BiConsumer<Acc, BigDecimal> add) {
        jdbc.sql(sql)
                .param("projectId", projectId)
                .param("currency", currency.getCurrencyCode())
                .query((rs, i) -> {
                    add.accept(
                            months.computeIfAbsent(rs.getObject("month", LocalDate.class), m -> new Acc()),
                            rs.getBigDecimal("amount"));
                    return name;
                })
                .list();
    }

    private Project find(UUID id) {
        return repository.findById(id).orElseThrow(() -> ApiException.notFound("error.projectNotFound"));
    }

    private static BigDecimal scaled(BigDecimal amount, Currency c) {
        return amount == null ? null : Money.scaled(amount, c);
    }

    private static BigDecimal rate(BigDecimal actual, BigDecimal budget) {
        if (budget == null || budget.signum() == 0) return null;
        return actual.multiply(BigDecimal.valueOf(100)).divide(budget, 1, RoundingMode.HALF_UP);
    }

    private static BigDecimal hours(BigDecimal h) {
        return h == null ? null : h.setScale(2, RoundingMode.HALF_UP);
    }
}
