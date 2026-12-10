package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.receivable.ReceivableDtos.Aging;
import com.sorark.pms.receivable.ReceivableDtos.ReceivableSummary;
import com.sorark.pms.receivable.ReceivableService;
import com.sorark.raku.ai.tool.AiTool;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import org.springframework.stereotype.Component;

/** AI 对话中查询売掛金残高（按取引先、按账龄：支付期限的未到期 / 逾期 1〜30 / 31〜60 / 61 天以上）。 */
@Component
public class ReceivableAiTool implements AiTool<ReceivableAiTool.Params> {

    private final ReceivableService receivables;

    ReceivableAiTool(ReceivableService receivables) {
        this.receivables = receivables;
    }

    public record Params(
            @JsonPropertyDescription("Customer (partner) code. Empty: all customers")
            String partnerCode,

            @JsonPropertyDescription(
                    "Only customers with an overdue balance (payment due date has passed). Default false")
            Boolean overdueOnly) {}

    public record Row(
            String partnerCode,
            String partnerName,
            java.util.Currency currency,
            int invoiceCount,
            LocalDate oldestDueDate,
            Aging aging) {}

    public record Total(java.util.Currency currency, int invoiceCount, Aging aging) {}

    public record Result(LocalDate asOf, long customers, List<Row> rows, List<Total> totals) {}

    @Override
    public String name() {
        return "receivable_summary";
    }

    @Override
    public String description() {
        return "Outstanding receivables (issued invoices not fully paid) per customer, aged by payment due date:"
                + " notDue, overdue30 (1-30 days past due), overdue60 (31-60), overdueOver60 (61+) and total."
                + " Returns the " + AiLookup.MAX_ROWS + " customers with the largest balance, and the totals of ALL"
                + " customers per currency (totals are not limited by partnerCode / overdueOnly).";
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
    public Object call(Params p) {
        ReceivableSummary summary = receivables.summary();
        var code = AiLookup.blank(p.partnerCode());
        boolean overdueOnly = Boolean.TRUE.equals(p.overdueOnly());
        var rows = summary.rows().stream()
                .filter(r -> code == null || r.partnerCode().equalsIgnoreCase(code))
                .filter(r -> !overdueOnly || overdue(r.aging()))
                .sorted(Comparator.comparing((com.sorark.pms.receivable.ReceivableDtos.ReceivableRow r) ->
                                r.aging().total())
                        .reversed())
                .toList();
        var shown = rows.stream()
                .limit(AiLookup.MAX_ROWS)
                .map(r -> new Row(
                        r.partnerCode(), r.partnerName(), r.currency(), r.invoiceCount(), r.oldestDueDate(), r.aging()))
                .toList();
        var totals = summary.totals().stream()
                .map(t -> new Total(t.currency(), t.invoiceCount(), t.aging()))
                .toList();
        return new Result(summary.asOf(), rows.size(), shown, totals);
    }

    private static boolean overdue(Aging a) {
        return a.overdue30().signum() > 0
                || a.overdue60().signum() > 0
                || a.overdueOver60().signum() > 0;
    }
}
