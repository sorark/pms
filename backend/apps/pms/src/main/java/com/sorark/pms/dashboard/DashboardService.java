package com.sorark.pms.dashboard;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.dashboard.DashboardDtos.BillingSummary;
import com.sorark.pms.dashboard.DashboardDtos.CountAmount;
import com.sorark.pms.dashboard.DashboardDtos.DashboardResponse;
import com.sorark.pms.dashboard.DashboardDtos.ExpenseCounts;
import com.sorark.pms.dashboard.DashboardDtos.ExpiringOrder;
import com.sorark.pms.dashboard.DashboardDtos.LeaveSummary;
import com.sorark.pms.dashboard.DashboardDtos.MySummary;
import com.sorark.pms.dashboard.DashboardDtos.MyWorkMonth;
import com.sorark.pms.dashboard.DashboardDtos.OrderSummary;
import com.sorark.pms.dashboard.DashboardDtos.ReceivableAmount;
import com.sorark.pms.dashboard.DashboardDtos.UnbilledMonth;
import com.sorark.pms.employee.EmployeeRepository;
import com.sorark.pms.expense.ExpenseDtos.ExpenseQuery;
import com.sorark.pms.expense.ExpenseDtos.ExpenseResponse;
import com.sorark.pms.expense.ExpenseService;
import com.sorark.pms.expense.ExpenseState;
import com.sorark.pms.invoice.InvoiceService;
import com.sorark.pms.leave.LeaveService;
import com.sorark.pms.receivable.ReceivableService;
import com.sorark.pms.worktime.WorkMonthState;
import com.sorark.pms.worktime.WorkTimeService;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Currency;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * ホーム（ダッシュボード）：自分の待ち作業（作業時間・経費・年休）、受注（終了が近い受注・今月の受注・見込み）、請求（請求書を作っていない受注）。
 * 数字は後台で集計し、明細は各画面で見る
 */
@Service
@Transactional(readOnly = true)
public class DashboardService {

    /** 終了が近い受注：今日から 60 日以内に終わる受注 */
    static final int EXPIRING_DAYS = 60;

    /** 年休の期限が近い：90 日以内 */
    static final int LEAVE_EXPIRING_DAYS = 90;

    private static final int EXPIRING_LIMIT = 10;

    private final JdbcClient jdbc;
    private final EmployeeRepository employees;
    private final WorkTimeService worktime;
    private final ExpenseService expenses;
    private final LeaveService leaves;
    private final InvoiceService invoices;
    private final ReceivableService receivables;
    private final RakuSystemProperties system;
    private final Clock clock;

    public DashboardService(
            JdbcClient jdbc,
            EmployeeRepository employees,
            WorkTimeService worktime,
            ExpenseService expenses,
            LeaveService leaves,
            InvoiceService invoices,
            ReceivableService receivables,
            RakuSystemProperties system,
            Clock clock) {
        this.jdbc = jdbc;
        this.employees = employees;
        this.worktime = worktime;
        this.expenses = expenses;
        this.leaves = leaves;
        this.invoices = invoices;
        this.receivables = receivables;
        this.system = system;
        this.clock = clock;
    }

    public DashboardResponse get() {
        var today = LocalDate.now(clock.withZone(system.zone()));
        return new DashboardResponse(
                me(today),
                permitted(PmsPermissions.ORDER_VIEW) ? orders(today) : null,
                permitted(PmsPermissions.INVOICE_VIEW) ? billing(today) : null);
    }

    private MySummary me(LocalDate today) {
        var userId = currentUserId();
        var employee = userId == null ? null : employees.findByUserId(userId).orElse(null);
        if (employee == null) return null;
        var thisMonth = YearMonth.from(today);
        var months = new ArrayList<MyWorkMonth>();
        var last = worktime.mine(thisMonth.minusMonths(1).toString());
        if (last.status() != WorkMonthState.APPROVED)
            months.add(new MyWorkMonth(last.month(), last.status(), last.totalHours()));
        var current = worktime.mine(thisMonth.toString());
        months.add(new MyWorkMonth(current.month(), current.status(), current.totalHours()));

        var mine = expenses.list(new ExpenseQuery(1, 100, null, null, null, null, null, true, null, null))
                .list();
        LeaveSummary leave = null;
        var detail = leaves.mine();
        if (detail.eligible()) {
            var limit = today.plusDays(LEAVE_EXPIRING_DAYS);
            var soon = detail.grants().stream()
                    .filter(g -> !g.expired()
                            && g.remainingDays().signum() > 0
                            && g.expireDate().isBefore(limit))
                    .toList();
            leave = new LeaveSummary(
                    detail.balance().remaining(),
                    soon.stream().map(g -> g.remainingDays()).reduce(BigDecimal.ZERO, BigDecimal::add),
                    soon.stream()
                            .map(g -> g.expireDate())
                            .min(Comparator.naturalOrder())
                            .orElse(null));
        }
        return new MySummary(
                months,
                new ExpenseCounts(
                        count(mine, ExpenseState.OPEN),
                        count(mine, ExpenseState.RETURNED),
                        count(mine, ExpenseState.PENDING),
                        count(mine, ExpenseState.APPROVED),
                        count(mine, ExpenseState.CONFIRMED)),
                leave);
    }

    private static int count(List<ExpenseResponse> list, ExpenseState state) {
        return (int) list.stream().filter(e -> e.status() == state).count();
    }

    private record ExpiringRow(
            UUID id, String number, String title, String partnerName, LocalDate endDate, boolean renewed) {}

    private record CountRow(String currency, int count, BigDecimal amount) {}

    private OrderSummary orders(LocalDate today) {
        // 同じプロジェクトで終了日の翌日以降に始まる受注があれば更新済み
        var expiringWhere = """
                from sales_order so join partner p on p.id = so.partner_id
                where so.deleted_at is null and so.status = 'ORDERED'
                  and so.end_date between :today and :until""";
        var params = new java.util.HashMap<String, Object>();
        params.put("today", today);
        params.put("until", today.plusDays(EXPIRING_DAYS));
        var rows = jdbc.sql("""
                        select so.id, so.number, so.title, p.name as partner_name, so.end_date,
                               exists (select 1 from sales_order n
                                       where n.deleted_at is null and n.project_id = so.project_id
                                         and n.id <> so.id and n.status not in ('LOST', 'CANCELLED')
                                         and n.start_date > so.end_date) as renewed
                        """ + expiringWhere + " order by so.end_date, so.number limit " + EXPIRING_LIMIT)
                .params(params)
                .query(ExpiringRow.class)
                .list();
        var total = jdbc.sql("select count(*) " + expiringWhere)
                .params(params)
                .query(Integer.class)
                .single();
        var month = YearMonth.from(today);
        var newThisMonth = amounts(jdbc.sql("""
                        select currency, count(*) as count, sum(amount) as amount from sales_order
                        where deleted_at is null and status in ('ORDERED', 'COMPLETED')
                          and order_date between :from and :to
                        group by currency order by currency""").param("from", month.atDay(1)).param("to", month.atEndOfMonth()));
        var prospects = amounts(jdbc.sql("""
                select currency, count(*) as count, sum(amount) as amount from sales_order
                where deleted_at is null and status = 'PROSPECT'
                group by currency order by currency"""));
        return new OrderSummary(
                rows.stream()
                        .map(r -> new ExpiringOrder(
                                r.id(), r.number(), r.title(), r.partnerName(), r.endDate(), r.renewed()))
                        .toList(),
                total,
                newThisMonth,
                prospects);
    }

    private static List<CountAmount> amounts(JdbcClient.StatementSpec sql) {
        return sql.query(CountRow.class).list().stream()
                .map(r -> {
                    var c = Currency.getInstance(r.currency());
                    return new CountAmount(c, r.count(), Money.scaled(r.amount(), c));
                })
                .toList();
    }

    /** 前月・今月の請求の候補のうち請求していない明細がある受注の件数と、売掛金の残高 */
    private BillingSummary billing(LocalDate today) {
        var month = YearMonth.from(today);
        var list = new ArrayList<UnbilledMonth>();
        for (var m : List.of(month.minusMonths(1), month)) {
            var count = (int) invoices.candidates(m.toString()).stream()
                    .filter(c -> c.invoicedLines() < c.billableLines())
                    .count();
            list.add(new UnbilledMonth(m.toString(), count));
        }
        var balances = receivables.summary().totals().stream()
                .map(t -> new ReceivableAmount(
                        t.currency(),
                        t.invoiceCount(),
                        t.aging().total(),
                        t.aging()
                                .overdue30()
                                .add(t.aging().overdue60())
                                .add(t.aging().overdueOver60())))
                .toList();
        return new BillingSummary(list, balances);
    }

    private static boolean permitted(String permission) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null
                && auth.getAuthorities().stream()
                        .anyMatch(a -> permission.equals(a.getAuthority()) || "*".equals(a.getAuthority()));
    }

    private static UUID currentUserId() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) return null;
        try {
            return UUID.fromString(auth.getName());
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
