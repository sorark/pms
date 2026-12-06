package com.sorark.raku.ai.tools;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.raku.ai.action.AiAction;
import com.sorark.raku.ai.action.AiProposal;
import com.sorark.raku.ai.action.AiProposal.AiChange;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.approval.ApprovalService;
import jakarta.validation.constraints.NotNull;
import java.util.ArrayList;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.http.HttpStatus;

/**
 * 框架自带的提案：承认、差し戻し、却下（承认辅助）。用户确认后才处理；能否处理由 ApprovalService 检查
 * （只有轮到的承认人可以处理，申请人不能处理自己的申请）。
 */
public class ProcessApprovalAction implements AiAction<ProcessApprovalAction.Params> {

    private final ApprovalService approvals;
    private final MessageSource messages;

    public ProcessApprovalAction(ApprovalService approvals, MessageSource messages) {
        this.approvals = approvals;
        this.messages = messages;
    }

    public record Params(
            @NotNull @JsonPropertyDescription("id of the approval request (from search_approvals)")
            UUID id,

            @NotNull @JsonPropertyDescription("approve, return (send back to the applicant) or reject")
            String decision,

            @JsonPropertyDescription("Comment. Required for return and reject; write it in the user's words")
            String comment,

            Long version) {}

    @Override
    public String name() {
        return "process_approval";
    }

    @Override
    public String description() {
        return "Approve, return or reject an approval request that is waiting for the user's approval."
                + " Return and reject need a comment (the reason); ask the user for it if missing.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public AiProposal<Params> propose(Params p) {
        if (p.id() == null) throw new IllegalArgumentException("id is required");
        var decision = decision(p.decision());
        var comment = p.comment() == null || p.comment().isBlank()
                ? null
                : p.comment().strip();
        if (comment == null && !decision.equals("approve"))
            throw ApiException.badRequest("error.approvalCommentRequired");
        var detail = approvals.detail(p.id());
        if (!detail.canApprove()) throw new ApiException(HttpStatus.FORBIDDEN, "error.approvalNotApprover");
        var r = detail.request();
        var title = String.join(
                " / ",
                r.typeName(),
                r.applicantName() == null ? "-" : r.applicantName(),
                r.summary() == null ? "" : r.summary());
        var changes = new ArrayList<AiChange>();
        changes.add(new AiChange(msg("ai.approval.decision"), null, msg("ai.approval." + decision)));
        if (comment != null) changes.add(new AiChange(msg("ai.approval.comment"), null, comment));
        return new AiProposal<>(title, changes, new Params(p.id(), decision, comment, r.version()));
    }

    @Override
    public String execute(Params p) {
        var decision = decision(p.decision());
        switch (decision) {
            case "approve" -> approvals.approve(p.id(), p.version(), p.comment());
            case "return" -> approvals.returnToApplicant(p.id(), p.version(), p.comment());
            default -> approvals.reject(p.id(), p.version(), p.comment());
        }
        return msg("ai.approval.done." + decision);
    }

    private static String decision(String value) {
        var d = value == null ? "" : value.strip().toLowerCase(Locale.ROOT);
        if (!d.equals("approve") && !d.equals("return") && !d.equals("reject"))
            throw new IllegalArgumentException("decision must be approve, return or reject");
        return d;
    }

    private String msg(String key) {
        return messages.getMessage(key, null, key, LocaleContextHolder.getLocale());
    }
}
