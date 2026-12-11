package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceQuery;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceResponse;
import com.sorark.pms.invoice.InvoiceService;
import com.sorark.raku.ai.tool.AiTool;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * AI 对话中查询请求书。请求先的联系人（姓名）、备注、取消理由不发送。
 * {@code number} 指定时返回该请求书的明细行与入金。
 */
@Component
public class InvoiceAiTool implements AiTool<InvoiceAiTool.Params> {

    private final InvoiceService invoices;
    private final AiLookup lookup;

    InvoiceAiTool(InvoiceService invoices, AiLookup lookup) {
        this.invoices = invoices;
        this.lookup = lookup;
    }

    public record Params(
            @JsonPropertyDescription(
                    "Invoice number (e.g. S2026-0001). When given, returns that invoice with its lines and payments")
            String number,

            @JsonPropertyDescription("Part of the invoice number, title, customer name or order number")
            String keyword,

            @JsonPropertyDescription("Billing month (yyyy-MM)")
            String month,

            @JsonPropertyDescription("Customer (partner) code")
            String partnerCode,

            @JsonPropertyDescription("Order number the invoice was created from")
            String orderNumber,

            @JsonPropertyDescription("draft, issued or cancelled")
            String status,

            @JsonPropertyDescription(
                    "Payment status of issued invoices: unpaid, partial, paid, overdue (past due date and not fully"
                            + " paid) or outstanding (not fully paid)")
            String payment,

            @JsonPropertyDescription("number.desc (default), dueDate.asc, total.desc, billingMonth.desc")
            String sort) {}

    public record Row(
            UUID id,
            String link,
            String number,
            String title,
            String partnerCode,
            String partnerName,
            String billingMonth,
            String status,
            LocalDate invoiceDate,
            LocalDate dueDate,
            String currency,
            BigDecimal subtotal,
            BigDecimal tax,
            BigDecimal total,
            BigDecimal paidAmount,
            BigDecimal balance,
            String paymentStatus,
            boolean overdue,
            LocalDate deliveredOn) {}

    public record Line(
            String item,
            String unit,
            BigDecimal unitPrice,
            BigDecimal quantity,
            BigDecimal amount,
            String taxCategory,
            BigDecimal workHours,
            BigDecimal settlementAmount) {}

    public record Payment(LocalDate paymentDate, BigDecimal amount, BigDecimal fee) {}

    public record Result(long total, List<Row> rows, List<Line> lines, List<Payment> payments) {}

    @Override
    public String name() {
        return "search_invoices";
    }

    @Override
    public String description() {
        return "Search invoices (billing documents). Returns at most " + AiLookup.MAX_ROWS
                + " rows and the total count. Drafts have no number. balance is the unpaid amount of issued invoices."
                + " Pass number to also get the invoice lines and the payments applied to it.";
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
        var number = AiLookup.blank(p.number());
        if (number != null) {
            var invoice = invoices.get(lookup.invoice(number));
            var lines = invoice.lines().stream()
                    .map(l -> new Line(
                            l.item(),
                            l.unit() == null ? null : l.unit().name().toLowerCase(),
                            l.unitPrice(),
                            l.quantity(),
                            l.amount(),
                            l.taxCategory() == null
                                    ? null
                                    : l.taxCategory().name().toLowerCase(),
                            l.workHours(),
                            l.settlementAmount()))
                    .toList();
            var payments = invoice.payments() == null
                    ? List.<Payment>of()
                    : invoice.payments().stream()
                            .map(x -> new Payment(x.paymentDate(), x.amount(), x.fee()))
                            .toList();
            return new Result(1, List.of(row(invoice)), lines, payments);
        }
        var sort = AiLookup.blank(p.sort()) == null ? "number.desc" : p.sort().strip();
        var page = invoices.list(new InvoiceQuery(
                1,
                AiLookup.MAX_ROWS,
                AiLookup.blank(p.keyword()),
                AiLookup.blank(p.month()),
                lookup.partner(p.partnerCode()),
                lookup.order(p.orderNumber()),
                AiLookup.blank(p.status()),
                AiLookup.blank(p.payment()),
                null,
                sort));
        return new Result(
                page.total(), page.list().stream().map(InvoiceAiTool::row).toList(), List.of(), List.of());
    }

    private static Row row(InvoiceResponse i) {
        return new Row(
                i.id(),
                "/invoices/" + i.id(),
                i.number(),
                i.title(),
                i.partner() == null ? null : i.partner().code(),
                i.partner() == null ? null : i.partner().name(),
                i.billingMonth(),
                i.status().name().toLowerCase(),
                i.invoiceDate(),
                i.dueDate(),
                i.currency().getCurrencyCode(),
                i.subtotal(),
                i.tax(),
                i.total(),
                i.paidAmount(),
                i.balance(),
                i.paymentStatus() == null ? null : i.paymentStatus().name().toLowerCase(),
                i.overdue(),
                i.deliveredOn());
    }
}
