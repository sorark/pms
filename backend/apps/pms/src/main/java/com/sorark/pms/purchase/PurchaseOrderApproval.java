package com.sorark.pms.purchase;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.dept.DeptApprovers;
import com.sorark.pms.purchase.PurchaseDtos.PurchasePayload;
import com.sorark.raku.system.approval.Applicant;
import com.sorark.raku.system.approval.ApprovalContext;
import com.sorark.raku.system.approval.ApprovalHandler;
import com.sorark.raku.system.approval.ApprovalStepDef;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * 発注の承認申請。下書きを登録した担当（purchase:edit）が申請し、発注の部署の承認者（purchase:approve、DeptApprovers）が承認すると発注済みになり、注文書 PDF を保存する。
 * 承認中の発注は変更できず、差し戻されたら修正して再申請する。
 */
@Component
class PurchaseOrderApproval implements ApprovalHandler<PurchasePayload> {

    static final String TYPE = "purchase.order";

    private final PurchaseService purchases;
    private final DeptApprovers approvers;

    PurchaseOrderApproval(PurchaseService purchases, DeptApprovers approvers) {
        this.approvers = approvers;
        this.purchases = purchases;
    }

    static String subjectKey(UUID purchaseId) {
        return "purchase:" + purchaseId;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<PurchasePayload> payloadType() {
        return PurchasePayload.class;
    }

    @Override
    public void validate(PurchasePayload p, Applicant applicant) {
        purchases.checkSubmittable(p);
    }

    @Override
    public String summary(PurchasePayload p, Applicant applicant) {
        return purchases.summary(p);
    }

    @Override
    public List<ApprovalStepDef> route(PurchasePayload p, Applicant applicant) {
        return List.of(approvers.step(
                "approval.step.purchaseApprover",
                PmsPermissions.PURCHASE_APPROVE,
                purchases.approvalDept(p),
                applicant.userId()));
    }

    @Override
    public String subjectKey(PurchasePayload p, Applicant applicant) {
        return subjectKey(p.purchaseId());
    }

    @Override
    public void onApproved(PurchasePayload p, ApprovalContext context) {
        purchases.approved(p, context.applicantId());
    }

    @Override
    public String viewPermission() {
        return PmsPermissions.PURCHASE_VIEW;
    }
}
