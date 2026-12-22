package com.sorark.pms.expense;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.dept.DeptApprovers;
import com.sorark.pms.expense.ExpenseDtos.ExpensePayload;
import com.sorark.raku.system.approval.Applicant;
import com.sorark.raku.system.approval.ApprovalContext;
import com.sorark.raku.system.approval.ApprovalHandler;
import com.sorark.raku.system.approval.ApprovalStepDef;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** 経費精算の承認：1 段階（expense:approve）。承認されると承認済みになり、経理（expense:pay）に確認を依頼する */
@Component
class ExpenseClaimApproval implements ApprovalHandler<ExpensePayload> {

    static final String TYPE = "expense.claim";

    private final ExpenseService service;
    private final DeptApprovers approvers;

    ExpenseClaimApproval(ExpenseService service, DeptApprovers approvers) {
        this.approvers = approvers;
        this.service = service;
    }

    static String subjectKey(UUID claimId) {
        return "expense:" + claimId;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<ExpensePayload> payloadType() {
        return ExpensePayload.class;
    }

    @Override
    public void validate(ExpensePayload p, Applicant applicant) {
        service.checkSubmittable(p);
    }

    @Override
    public String summary(ExpensePayload p, Applicant applicant) {
        return service.summary(p);
    }

    @Override
    public List<ApprovalStepDef> route(ExpensePayload p, Applicant applicant) {
        return List.of(approvers.step(
                "approval.step.expenseApprover",
                PmsPermissions.EXPENSE_APPROVE,
                service.approvalDept(p),
                applicant.userId()));
    }

    @Override
    public String subjectKey(ExpensePayload p, Applicant applicant) {
        return subjectKey(p.claimId());
    }

    @Override
    public void onApproved(ExpensePayload p, ApprovalContext context) {
        service.approved(p, context.approverId());
    }

    @Override
    public String viewPermission() {
        return PmsPermissions.EXPENSE_VIEW;
    }
}
