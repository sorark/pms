package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.payment.PaymentDtos.AllocationRequest;
import com.sorark.pms.payment.PaymentDtos.PaymentRequest;
import com.sorark.pms.payment.PaymentMethod;
import com.sorark.pms.payment.PaymentService;
import com.sorark.raku.ai.action.AiAction;
import com.sorark.raku.ai.action.AiProposal;
import com.sorark.raku.ai.action.AiProposal.AiChange;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * AI 提案：登记入金，并消込到请求书。AI 只生成提案，用户确认后才通过 PaymentService 登记
 * （与入金画面相同的校验：余额、手续费、币种）。需要 payment:edit。
 */
@Component
public class RegisterPaymentAction implements AiAction<RegisterPaymentAction.Params> {

    private final PaymentService payments;
    private final ActionSupport support;

    RegisterPaymentAction(PaymentService payments, ActionSupport support) {
        this.payments = payments;
        this.support = support;
    }

    public record Allocation(
            @JsonPropertyDescription("Invoice number (e.g. S2026-0001) the money is applied to")
            String invoiceNumber,

            @JsonPropertyDescription("Amount applied to this invoice")
            BigDecimal amount,

            @JsonPropertyDescription("Bank transfer fee the customer deducted from this invoice. Omit if none")
            BigDecimal fee) {}

    public record Params(
            @JsonPropertyDescription("Customer (partner) code")
            String partnerCode,

            @JsonPropertyDescription("Date the money was received (yyyy-MM-dd, not in the future)")
            LocalDate paymentDate,

            @JsonPropertyDescription("Amount received") BigDecimal amount,

            @JsonPropertyDescription("transfer (default) or other")
            String method,

            @JsonPropertyDescription("Note. Omit if none") String note,

            @JsonPropertyDescription(
                    "Which invoices the money is applied to. Omit or leave empty to register the payment unapplied")
            List<Allocation> allocations) {}

    @Override
    public String name() {
        return "register_payment";
    }

    @Override
    public String description() {
        return "Register a customer payment (money received) and apply it to invoices. The applied amounts plus fees"
                + " must not exceed the payment amount or the invoice balances. Use search_invoices to find invoice"
                + " numbers and balances first.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.PAYMENT_EDIT;
    }

    @Override
    public AiProposal<Params> propose(Params p) {
        var r = request(p);
        var currency = support.currencies.defaultCurrency();
        var changes = new ArrayList<AiChange>();
        changes.add(new AiChange(support.field("partner"), null, support.lookup.name("partner", r.partnerId())));
        changes.add(
                new AiChange(support.field("paymentDate"), null, r.paymentDate().toString()));
        changes.add(new AiChange(support.field("amount"), null, support.money(r.amount(), currency)));
        changes.add(new AiChange(
                support.field("method"),
                null,
                support.msg("ai.payment.method." + r.method().name().toLowerCase())));
        for (int i = 0; i < r.allocations().size(); i++) {
            var a = r.allocations().get(i);
            var number = p.allocations().get(i).invoiceNumber().strip();
            var fee = a.fee() == null || a.fee().signum() == 0 ? "" : " (" + support.money(a.fee(), currency) + ")";
            changes.add(new AiChange(
                    support.msg("ai.field.allocation", number), null, support.money(a.amount(), currency) + fee));
        }
        if (r.note() != null) changes.add(new AiChange(support.field("note"), null, r.note()));
        return new AiProposal<>(
                support.msg("ai.action.payment.register.title", support.lookup.name("partner", r.partnerId())),
                changes,
                p);
    }

    @Override
    public String execute(Params p) {
        var r = support.validated(request(p));
        payments.create(r);
        return support.msg("ai.action.payment.register.done", support.lookup.name("partner", r.partnerId()));
    }

    private PaymentRequest request(Params p) {
        if (ActionSupport.blank(p.partnerCode())) throw new IllegalArgumentException("partnerCode is required");
        if (p.paymentDate() == null) throw new IllegalArgumentException("paymentDate is required");
        if (p.amount() == null || p.amount().signum() <= 0)
            throw new IllegalArgumentException("amount must be greater than 0");
        var allocations = new ArrayList<AllocationRequest>();
        if (p.allocations() != null)
            for (var a : p.allocations()) {
                if (ActionSupport.blank(a.invoiceNumber()))
                    throw new IllegalArgumentException("Each allocation needs an invoiceNumber");
                if (a.amount() == null) throw new IllegalArgumentException("Each allocation needs an amount");
                allocations.add(new AllocationRequest(support.lookup.invoice(a.invoiceNumber()), a.amount(), a.fee()));
            }
        return new PaymentRequest(
                support.lookup.partner(p.partnerCode()),
                p.paymentDate(),
                p.amount(),
                null,
                ActionSupport.blank(p.method())
                        ? PaymentMethod.TRANSFER
                        : ActionSupport.parseEnum(PaymentMethod.class, p.method(), "method"),
                ActionSupport.blank(p.note()) ? null : p.note().strip(),
                allocations,
                null);
    }
}
