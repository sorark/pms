package com.sorark.pms.invoice;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.invoice.InvoiceDtos.IssuePayload;
import com.sorark.raku.system.approval.Applicant;
import com.sorark.raku.system.approval.ApprovalContext;
import com.sorark.raku.system.approval.ApprovalHandler;
import com.sorark.raku.system.approval.ApprovalStepDef;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * 請求書の確定申請。下書きを作成した担当（invoice:edit）が申請し、経理担当（invoice:issue）が承認すると確定（採番・宛名の確定）する。
 * 承認中の請求書は変更できず、差し戻されたら修正して再申請する。
 */
@Component
class InvoiceIssueApproval implements ApprovalHandler<IssuePayload> {

    static final String TYPE = "invoice.issue";

    private final InvoiceService invoices;

    InvoiceIssueApproval(InvoiceService invoices) {
        this.invoices = invoices;
    }

    static String subjectKey(UUID invoiceId) {
        return "invoice:" + invoiceId;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<IssuePayload> payloadType() {
        return IssuePayload.class;
    }

    @Override
    public void validate(IssuePayload p, Applicant applicant) {
        invoices.checkIssuable(p);
    }

    @Override
    public String summary(IssuePayload p, Applicant applicant) {
        return invoices.issueSummary(p);
    }

    @Override
    public List<ApprovalStepDef> route(IssuePayload p, Applicant applicant) {
        return List.of(ApprovalStepDef.permission("approval.step.accounting", PmsPermissions.INVOICE_ISSUE));
    }

    @Override
    public String subjectKey(IssuePayload p, Applicant applicant) {
        return subjectKey(p.invoiceId());
    }

    @Override
    public void onApproved(IssuePayload p, ApprovalContext context) {
        invoices.issueApproved(p);
    }

    @Override
    public String viewPermission() {
        return PmsPermissions.INVOICE_VIEW;
    }
}
