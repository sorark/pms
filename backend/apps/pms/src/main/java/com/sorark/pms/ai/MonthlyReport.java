package com.sorark.pms.ai;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.receivable.ReceivableService;
import com.sorark.raku.ai.action.AiActionService;
import com.sorark.raku.ai.report.AiReport;
import com.sorark.raku.ai.tool.AiChart;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.RakuSystemProperties;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * AI 报告草稿：月度经营报告（受注・请求・入金・売掛金）。数字全部由系统的聚合 SQL 计算，AI 只写说明。
 * 需要 invoice:view；受注的部分只在提交人有 order:view 时放进数据（与画面一致）。没有个人信息。
 */
@Component
public class MonthlyReport implements AiReport<MonthlyReport.Params> {

    private final StatsSupport stats;
    private final InvoiceStatsTool invoiceStats;
    private final ReceivableService receivables;
    private final Currencies currencies;
    private final RakuSystemProperties system;
    private final Clock clock;

    MonthlyReport(
            StatsSupport stats,
            InvoiceStatsTool invoiceStats,
            ReceivableService receivables,
            Currencies currencies,
            RakuSystemProperties system,
            Clock clock) {
        this.stats = stats;
        this.invoiceStats = invoiceStats;
        this.receivables = receivables;
        this.currencies = currencies;
        this.system = system;
        this.clock = clock;
    }

    /**
     * @param month 对象月（yyyy-MM）。省略时为上个月
     * @param focus 用户想重点看的内容（可省略）
     */
    public record Params(
            @Pattern(regexp = "\\d{4}-\\d{2}") String month,
            @Size(max = 500) String focus) {}

    /** 受注：该月新受注（受注日在该月）与月末时点进行中的受注 */
    public record Sales(int newOrders, BigDecimal newOrderAmount, int activeOrders) {}

    /** 请求：请求月为该月的请求书（已确认），以及还没确认的下書き */
    public record Billing(int issuedInvoices, BigDecimal subtotal, BigDecimal total, int draftInvoices) {}

    /** 入金：该月收到的入金 */
    public record Receipts(int payments, BigDecimal amount) {}

    /** 逾期的顾客（逾期金额大的前 5 家） */
    public record OverdueCustomer(String code, String name, BigDecimal overdue, LocalDate oldestDueDate) {}

    public record Receivable(LocalDate asOf, BigDecimal total, BigDecimal overdue, List<OverdueCustomer> topOverdue) {}

    public record Data(
            String month,
            String currency,
            Sales sales,
            Billing billing,
            Receipts receipts,
            Receivable receivable,
            List<AiChart> charts) {}

    @Override
    public String type() {
        return "pms.monthly";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.INVOICE_VIEW;
    }

    YearMonth month(Params p) {
        return p.month() == null || p.month().isBlank()
                ? YearMonth.now(clock.withZone(system.zone())).minusMonths(1)
                : YearMonth.parse(p.month());
    }

    @Override
    public Object data(Params p) {
        var month = month(p);
        var from = month.atDay(1);
        var to = month.atEndOfMonth();
        var currency = currencies.defaultCurrency();
        var code = currency.getCurrencyCode();
        var jdbc = stats.jdbc();
        var charts = new ArrayList<AiChart>();

        // 受注：有 order:view 时才放进数据
        Sales sales = null;
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (AiActionService.permitted(PmsPermissions.ORDER_VIEW, auth)) {
            var row = jdbc.sql("""
                            select count(*) as n, coalesce(sum(amount), 0) as amount from sales_order
                            where deleted_at is null and currency = :currency and order_date between :from and :to
                              and status in ('ORDERED', 'COMPLETED')""")
                    .param("currency", code)
                    .param("from", from)
                    .param("to", to)
                    .query((rs, i) -> new Object[] {rs.getInt("n"), rs.getBigDecimal("amount")})
                    .single();
            int active = jdbc.sql("""
                            select count(*) from sales_order where deleted_at is null and status = 'ORDERED'
                              and start_date <= :to and end_date >= :to""").param("to", to).query(Integer.class).single();
            sales = new Sales((Integer) row[0], Money.scaled((BigDecimal) row[1], currency), active);
            var byType = stats.query(
                    jdbc.sql("""
                            select contract_type as k, coalesce(sum(amount), 0) as v from sales_order
                            where deleted_at is null and currency = :currency and order_date between :from and :to
                              and status in ('ORDERED', 'COMPLETED') group by 1""").param("currency", code).param("from", from).param("to", to));
            charts.add(stats.chart(
                    stats.msg("ai.report.newOrders") + " / " + stats.msg("ai.stats.by.contractType"),
                    code,
                    stats.msg("ai.stats.order.amount"),
                    byType,
                    List.of("QUASI_MANDATE", "CONTRACT_WORK", "DISPATCH", "OTHER"),
                    k -> stats.msg("ai.order.contractType." + k.toLowerCase()),
                    currency));
        }

        var billing = jdbc.sql("""
                        select count(*) filter (where status = 'ISSUED') as issued,
                               coalesce(sum(subtotal) filter (where status = 'ISSUED'), 0) as subtotal,
                               coalesce(sum(total) filter (where status = 'ISSUED'), 0) as total,
                               count(*) filter (where status = 'DRAFT') as drafts
                        from invoice where deleted_at is null and currency = :currency and billing_month = :month""")
                .param("currency", code)
                .param("month", from)
                .query((rs, i) -> new Billing(
                        rs.getInt("issued"),
                        Money.scaled(rs.getBigDecimal("subtotal"), currency),
                        Money.scaled(rs.getBigDecimal("total"), currency),
                        rs.getInt("drafts")))
                .single();
        // 请求金额：近 6 个月的推移（没有请求的月份也列出，值为 0，避免 AI 误以为缺数据）、该月按顾客
        var trendFrom = from.minusMonths(5);
        var trend = stats.query(
                jdbc.sql("""
                        select to_char(billing_month, 'YYYY-MM') as k, coalesce(sum(total), 0) as v from invoice
                        where deleted_at is null and status = 'ISSUED' and currency = :currency
                          and billing_month between :from and :to
                        group by 1""").param("currency", code).param("from", trendFrom).param("to", from));
        var months = new ArrayList<String>();
        for (int i = 0; i < 6; i++)
            months.add(YearMonth.from(trendFrom).plusMonths(i).toString());
        charts.add(stats.chart(
                stats.msg("ai.stats.invoice.total") + " / " + stats.msg("ai.stats.by.month"),
                code,
                stats.msg("ai.stats.invoice.total"),
                trend,
                months,
                k -> k,
                currency));
        charts.add((AiChart) invoiceStats.call(new InvoiceStatsTool.Params("customer", "total", from, from)));

        var receipts = jdbc.sql("""
                        select count(*) as n, coalesce(sum(amount), 0) as amount from payment
                        where deleted_at is null and currency = :currency and payment_date between :from and :to""")
                .param("currency", code)
                .param("from", from)
                .param("to", to)
                .query((rs, i) -> new Receipts(rs.getInt("n"), Money.scaled(rs.getBigDecimal("amount"), currency)))
                .single();

        // 売掛金：报告生成时点（不是月末）
        var summary = receivables.summary();
        var total = summary.totals().stream()
                .filter(t -> t.currency().equals(currency))
                .findFirst()
                .orElse(null);
        var top = summary.rows().stream()
                .filter(r -> r.currency().equals(currency))
                .map(r -> new OverdueCustomer(
                        r.partnerCode(),
                        r.partnerName(),
                        r.aging()
                                .overdue30()
                                .add(r.aging().overdue60())
                                .add(r.aging().overdueOver60()),
                        r.oldestDueDate()))
                .filter(c -> c.overdue().signum() > 0)
                .sorted(Comparator.comparing(OverdueCustomer::overdue).reversed())
                .limit(5)
                .toList();
        var receivable = new Receivable(
                summary.asOf(),
                total == null
                        ? Money.scaled(BigDecimal.ZERO, currency)
                        : total.aging().total(),
                total == null
                        ? Money.scaled(BigDecimal.ZERO, currency)
                        : total.aging()
                                .overdue30()
                                .add(total.aging().overdue60())
                                .add(total.aging().overdueOver60()),
                top);

        return new Data(month.toString(), code, sales, billing, receipts, receivable, charts);
    }

    @Override
    public String instructions(Params p) {
        var focus =
                p.focus() == null || p.focus().isBlank() ? "" : "\nThe reader especially wants to know: " + p.focus();
        return """
                Write the monthly business report of an IT services company for the management meeting, for the month \
                in the data (amounts in the currency of the data; the company bills monthly).
                Sections: 1. Summary (3-5 bullet points); 2. Sales: new orders of the month and by contract type \
                (skip this section when "sales" is null); 3. Billing: issued invoices of the billing month, the \
                6-month trend and the main customers, and drafts not confirmed yet; 4. Collection: money received in \
                the month and the outstanding receivables, naming the overdue customers; 5. Points to check (2-4 items).
                Include the 6-month trend chart and, when present, the contract type chart. Use only the numbers in the \
                data. A 0 means there was nothing (for example no invoices in that month); it is not missing data, so do \
                not ask for more data. When a value is 0, say so plainly instead of guessing why. The receivables are as \
                of "receivable.asOf" (the report date), not the end of the month.\
                """ + focus;
    }

    @Override
    public String fileName(Params p) {
        return "monthly-report-" + month(p);
    }
}
