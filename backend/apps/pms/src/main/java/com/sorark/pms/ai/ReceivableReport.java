package com.sorark.pms.ai;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.receivable.ReceivableDtos.Aging;
import com.sorark.pms.receivable.ReceivableService;
import com.sorark.raku.ai.report.AiReport;
import com.sorark.raku.ai.tool.AiChart;
import com.sorark.raku.ai.tool.AiChart.Series;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * AI 报告草稿：売掛金・回收报告（账龄、逾期的请求书、近 6 个月的入金）。数字由系统计算，AI 只写说明和催收建议。
 * 需要 invoice:view。请求先的联系人（姓名）不放进数据。
 */
@Component
public class ReceivableReport implements AiReport<ReceivableReport.Params> {

    static final int MAX_CUSTOMERS = 30;
    static final int MAX_INVOICES = 50;

    private final StatsSupport stats;
    private final ReceivableService receivables;
    private final Currencies currencies;
    private final RakuSystemProperties system;
    private final Clock clock;

    ReceivableReport(
            StatsSupport stats,
            ReceivableService receivables,
            Currencies currencies,
            RakuSystemProperties system,
            Clock clock) {
        this.stats = stats;
        this.receivables = receivables;
        this.currencies = currencies;
        this.system = system;
        this.clock = clock;
    }

    /** @param focus 用户想重点看的内容（可省略） */
    public record Params(@Size(max = 500) String focus) {}

    public record Customer(String code, String name, int invoices, LocalDate oldestDueDate, Aging aging) {}

    public record OverdueInvoice(
            String number,
            String customerCode,
            String customerName,
            LocalDate dueDate,
            long daysOverdue,
            BigDecimal balance) {}

    public record Data(
            LocalDate asOf,
            String currency,
            Aging total,
            List<Customer> customers,
            long overdueInvoiceCount,
            List<OverdueInvoice> overdueInvoices,
            List<AiChart> charts) {}

    @Override
    public String type() {
        return "pms.receivables";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.INVOICE_VIEW;
    }

    @Override
    public Object data(Params p) {
        var currency = currencies.defaultCurrency();
        var code = currency.getCurrencyCode();
        var today = LocalDate.now(clock.withZone(system.zone()));
        var summary = receivables.summary();
        var total = summary.totals().stream()
                .filter(t -> t.currency().equals(currency))
                .map(t -> t.aging())
                .findFirst()
                .orElse(null);
        var customers = summary.rows().stream()
                .filter(r -> r.currency().equals(currency))
                .sorted(Comparator.comparing((com.sorark.pms.receivable.ReceivableDtos.ReceivableRow r) ->
                                r.aging().total())
                        .reversed())
                .limit(MAX_CUSTOMERS)
                .map(r ->
                        new Customer(r.partnerCode(), r.partnerName(), r.invoiceCount(), r.oldestDueDate(), r.aging()))
                .toList();

        var jdbc = stats.jdbc();
        var overdue = jdbc.sql("""
                        select i.number, pt.code, pt.name, i.due_date, i.total - i.paid_amount as balance
                        from invoice i join partner pt on pt.id = i.partner_id
                        where i.deleted_at is null and i.status = 'ISSUED' and i.currency = :currency
                          and i.paid_amount < i.total and i.due_date < :today
                        order by i.due_date, i.number""")
                .param("currency", code)
                .param("today", today)
                .query((rs, i) -> {
                    var due = rs.getDate("due_date").toLocalDate();
                    return new OverdueInvoice(
                            rs.getString("number"),
                            rs.getString("code"),
                            rs.getString("name"),
                            due,
                            ChronoUnit.DAYS.between(due, today),
                            Money.scaled(rs.getBigDecimal("balance"), currency));
                })
                .list();

        var charts = new ArrayList<AiChart>();
        if (total != null)
            charts.add(AiChart.of(
                    stats.msg("ai.report.aging"),
                    code,
                    List.of(
                            stats.msg("ai.report.aging.notDue"),
                            stats.msg("ai.report.aging.overdue30"),
                            stats.msg("ai.report.aging.overdue60"),
                            stats.msg("ai.report.aging.overdueOver60")),
                    List.of(new Series(
                            stats.msg("ai.stats.invoice.balance"),
                            List.of(total.notDue(), total.overdue30(), total.overdue60(), total.overdueOver60())))));
        // 近 6 个月的入金（按入金日的月份）
        var first = today.withDayOfMonth(1).minusMonths(5);
        var receipts = stats.query(jdbc.sql("""
                        select to_char(payment_date, 'YYYY-MM') as k, coalesce(sum(amount), 0) as v from payment
                        where deleted_at is null and currency = :currency and payment_date >= :from
                        group by 1 order by 1""").param("currency", code).param("from", first));
        var months = new ArrayList<String>();
        for (int i = 0; i < 6; i++) months.add(first.plusMonths(i).toString().substring(0, 7));
        charts.add(stats.chart(
                stats.msg("ai.report.receipts") + " / " + stats.msg("ai.stats.by.month"),
                code,
                stats.msg("ai.report.receipts"),
                receipts,
                months,
                k -> k,
                currency));

        return new Data(
                summary.asOf(),
                code,
                total,
                customers,
                overdue.size(),
                overdue.stream().limit(MAX_INVOICES).toList(),
                charts);
    }

    @Override
    public String instructions(Params p) {
        var focus =
                p.focus() == null || p.focus().isBlank() ? "" : "\nThe reader especially wants to know: " + p.focus();
        return """
                Write a receivables and collection report for the accounting manager, as of the date in the data.
                Sections: 1. Summary (outstanding total, overdue total and share, 3-5 bullet points); 2. Aging: \
                explain the aging buckets with the aging chart; 3. Customers with outstanding balances (a table of the \
                main ones); 4. Overdue invoices: list them with days overdue, longest first; 5. Collection: the trend \
                of money received with its chart; 6. Recommended actions: concrete follow-ups per overdue customer \
                (for example confirm the payment schedule), most urgent first.
                Use only the numbers in the data. When there is nothing outstanding or overdue, say so briefly and keep \
                the report short.\
                """ + focus;
    }

    @Override
    public String fileName(Params p) {
        return "receivables-report-" + LocalDate.now(clock.withZone(system.zone()));
    }
}
