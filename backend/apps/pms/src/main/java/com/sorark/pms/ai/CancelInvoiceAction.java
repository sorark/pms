package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceCancelRequest;
import com.sorark.pms.invoice.InvoiceService;
import com.sorark.pms.invoice.InvoiceStatus;
import com.sorark.raku.ai.action.AiAction;
import com.sorark.raku.ai.action.AiProposal;
import com.sorark.raku.ai.action.AiProposal.AiChange;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * AI 提案：取消已确认的请求书（理由必填，会通知营业担当）。AI 只生成提案，用户确认后才通过 InvoiceService 取消
 * （与请求书画面相同的检查：已有入金的请求书不能取消）。需要 invoice:issue。
 */
@Component
public class CancelInvoiceAction implements AiAction<CancelInvoiceAction.Params> {

    private final InvoiceService invoices;
    private final ActionSupport support;

    CancelInvoiceAction(InvoiceService invoices, ActionSupport support) {
        this.invoices = invoices;
        this.support = support;
    }

    public record Params(
            @NotNull @JsonPropertyDescription("id of the issued invoice (from search_invoices)")
            UUID id,

            @JsonPropertyDescription("Reason for the cancellation (required, shown to the sales person)")
            String reason,

            Long version) {}

    @Override
    public String name() {
        return "cancel_invoice";
    }

    @Override
    public String description() {
        return "Cancel an issued (confirmed) invoice. A reason is required. An invoice that has payments applied cannot"
                + " be cancelled. Only ask for this when the user clearly wants the invoice cancelled.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.INVOICE_ISSUE;
    }

    @Override
    public AiProposal<Params> propose(Params p) {
        if (p.id() == null) throw new IllegalArgumentException("id is required");
        if (ActionSupport.blank(p.reason())) throw new IllegalArgumentException("reason is required");
        var i = invoices.get(p.id());
        if (i.status() != InvoiceStatus.ISSUED)
            throw new IllegalArgumentException("Only an issued invoice can be cancelled");
        var changes = List.of(
                new AiChange(
                        support.field("status"),
                        support.msg("ai.invoice.status.issued"),
                        support.msg("ai.invoice.status.cancelled")),
                new AiChange(support.field("total"), null, support.money(i.total(), i.currency())),
                new AiChange(support.field("reason"), null, p.reason().strip()));
        return new AiProposal<>(
                support.msg("ai.action.invoice.cancel.title", i.number()),
                changes,
                new Params(i.id(), p.reason().strip(), i.version()));
    }

    @Override
    public String execute(Params p) {
        if (p.id() == null || p.version() == null) throw new IllegalArgumentException("id and version are required");
        var cancelled = invoices.cancel(p.id(), support.validated(new InvoiceCancelRequest(p.version(), p.reason())));
        return support.msg("ai.action.invoice.cancel.done", cancelled.number());
    }
}
