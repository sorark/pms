package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.invoice.InvoiceDtos.IssueRequest;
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
 * AI 提案：提交下書き请求书的确认申请（进入承认流程，经理担当承认后才会确定、采番）。AI 只生成提案，用户确认后才通过
 * InvoiceService 提交（与请求书画面相同的检查）。承认本身由有权限的人在「申请与承认」画面（或用 process_approval 提案）完成。
 * 需要 invoice:edit。
 */
@Component
public class RequestInvoiceIssueAction implements AiAction<RequestInvoiceIssueAction.Params> {

    private final InvoiceService invoices;
    private final ActionSupport support;

    RequestInvoiceIssueAction(InvoiceService invoices, ActionSupport support) {
        this.invoices = invoices;
        this.support = support;
    }

    public record Params(
            @NotNull @JsonPropertyDescription("id of the draft invoice (from search_invoices)")
            UUID id,

            Long version) {}

    @Override
    public String name() {
        return "request_invoice_issue";
    }

    @Override
    public String description() {
        return "Submit a draft invoice for confirmation (an approval request). The invoice is confirmed and numbered"
                + " only after an authorized person approves the request. Only drafts can be submitted.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.INVOICE_EDIT;
    }

    @Override
    public AiProposal<Params> propose(Params p) {
        if (p.id() == null) throw new IllegalArgumentException("id is required");
        var i = invoices.get(p.id());
        if (i.status() != InvoiceStatus.DRAFT)
            throw new IllegalArgumentException("Only a draft invoice can be submitted for confirmation");
        var currency = i.currency();
        var changes = List.of(
                new AiChange(support.field("invoice"), null, i.title()),
                new AiChange(
                        support.field("customerName"),
                        null,
                        i.partner() == null ? "-" : i.partner().name()),
                new AiChange(support.field("billingMonth"), null, i.billingMonth()),
                new AiChange(support.field("total"), null, support.money(i.total(), currency)));
        return new AiProposal<>(
                support.msg("ai.action.invoice.requestIssue.title", i.title()),
                changes,
                new Params(i.id(), i.version()));
    }

    @Override
    public String execute(Params p) {
        if (p.id() == null || p.version() == null) throw new IllegalArgumentException("id and version are required");
        invoices.submitIssue(support.validated(new IssueRequest(p.id(), p.version())));
        return support.msg("ai.action.invoice.requestIssue.done");
    }
}
