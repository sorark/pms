package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.payment.PaymentDtos.PaymentQuery;
import com.sorark.pms.payment.PaymentService;
import com.sorark.raku.ai.tool.AiTool;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** AI 对话中查询入金与消込（入金分配到哪些请求书）。备注不发送。 */
@Component
public class PaymentAiTool implements AiTool<PaymentAiTool.Params> {

    private final PaymentService payments;
    private final AiLookup lookup;

    PaymentAiTool(PaymentService payments, AiLookup lookup) {
        this.payments = payments;
        this.lookup = lookup;
    }

    public record Params(
            @JsonPropertyDescription("Part of the customer name, kana or short name")
            String keyword,

            @JsonPropertyDescription("Customer (partner) code")
            String partnerCode,

            @JsonPropertyDescription("Only payments received on or after this date (yyyy-MM-dd)")
            LocalDate from,

            @JsonPropertyDescription("Only payments received on or before this date (yyyy-MM-dd)")
            LocalDate to,

            @JsonPropertyDescription("true: only payments not fully applied to invoices yet")
            Boolean unallocated,

            @JsonPropertyDescription("paymentDate.desc (default), paymentDate.asc, amount.desc")
            String sort) {}

    public record Allocation(String invoiceNumber, String invoiceTitle, BigDecimal amount, BigDecimal fee) {}

    public record Row(
            UUID id,
            String link,
            LocalDate paymentDate,
            String partnerCode,
            String partnerName,
            String currency,
            BigDecimal amount,
            String method,
            BigDecimal allocatedAmount,
            BigDecimal unallocatedAmount,
            List<Allocation> allocations) {}

    public record Result(long total, List<Row> rows) {}

    @Override
    public String name() {
        return "search_payments";
    }

    @Override
    public String description() {
        return "Search customer payments (money received) and which invoices they were applied to. Returns at most "
                + AiLookup.MAX_ROWS + " rows, newest first, and the total count. fee is the bank transfer fee the"
                + " customer deducted.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        // 与画面一致：查看入金需要 invoice:view
        return PmsPermissions.INVOICE_VIEW;
    }

    @Override
    public Object call(Params p) {
        var sort =
                AiLookup.blank(p.sort()) == null ? "paymentDate.desc" : p.sort().strip();
        var page = payments.list(new PaymentQuery(
                1,
                AiLookup.MAX_ROWS,
                AiLookup.blank(p.keyword()),
                lookup.partner(p.partnerCode()),
                p.from(),
                p.to(),
                p.unallocated(),
                null,
                sort));
        var rows = page.list().stream()
                .map(x -> new Row(
                        x.id(),
                        "/payments/" + x.id(),
                        x.paymentDate(),
                        x.partner() == null ? null : x.partner().code(),
                        x.partner() == null ? null : x.partner().name(),
                        x.currency().getCurrencyCode(),
                        x.amount(),
                        x.method().name().toLowerCase(),
                        x.allocatedAmount(),
                        x.unallocatedAmount(),
                        x.allocations().stream()
                                .map(a -> new Allocation(a.invoiceNumber(), a.invoiceTitle(), a.amount(), a.fee()))
                                .toList()))
                .toList();
        return new Result(page.total(), rows);
    }
}
