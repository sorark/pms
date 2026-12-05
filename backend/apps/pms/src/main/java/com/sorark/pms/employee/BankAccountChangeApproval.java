package com.sorark.pms.employee;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.employee.EmployeeChangeDtos.BankAccountChange;
import com.sorark.pms.employee.EmployeeChangeDtos.BankAccountSnapshot;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.approval.Applicant;
import com.sorark.raku.system.approval.ApprovalContext;
import com.sorark.raku.system.approval.ApprovalHandler;
import com.sorark.raku.system.approval.ApprovalStepDef;
import java.util.List;
import java.util.Objects;
import org.springframework.stereotype.Component;

/** 振込口座の登録・変更申請。口座担当（employee:bank）が承認すると口座に反映。 */
@Component
class BankAccountChangeApproval implements ApprovalHandler<BankAccountChange> {

    static final String TYPE = "employee.bankAccount";

    private final EmployeeRepository employees;
    private final EmployeeBankAccountRepository accounts;

    BankAccountChangeApproval(EmployeeRepository employees, EmployeeBankAccountRepository accounts) {
        this.employees = employees;
        this.accounts = accounts;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<BankAccountChange> payloadType() {
        return BankAccountChange.class;
    }

    @Override
    public void validate(BankAccountChange p, Applicant applicant) {
        if (!BankAccountDtos.BankAccountRequest.HOLDER
                .matcher(p.accountHolder())
                .matches())
            throw ApiException.badRequest("validation.accountHolder").withField("accountHolder");
        if (p.values().equals(current(p))) throw ApiException.badRequest("error.bankAccountUnchanged");
    }

    @Override
    public String summary(BankAccountChange p, Applicant applicant) {
        var e = employees.findById(p.employeeId()).orElseThrow(() -> ApiException.notFound("error.employeeNotFound"));
        return e.getCode() + " " + e.getName();
    }

    @Override
    public List<ApprovalStepDef> route(BankAccountChange p, Applicant applicant) {
        return List.of(ApprovalStepDef.permission("approval.step.accounting", PmsPermissions.EMPLOYEE_BANK));
    }

    @Override
    public String subjectKey(BankAccountChange p, Applicant applicant) {
        return "employee:" + p.employeeId();
    }

    @Override
    public Object snapshot(BankAccountChange p, Applicant applicant) {
        return current(p);
    }

    /**
     * 申請後に口座が変更・登録・削除されていた場合は反映しない。
     * 本人の申請なので、口座担当による変更時の「本人への通知」は送らない（承認の通知が届く）
     */
    @Override
    public void onApproved(BankAccountChange p, ApprovalContext context) {
        var account = accounts.findByEmployeeId(p.employeeId());
        if (!Objects.equals(
                account.map(BankAccountSnapshot::of).orElse(null), context.snapshot(BankAccountSnapshot.class)))
            throw ApiException.conflict("error.approvalTargetChanged");
        if (account.isPresent()) account.get().update(p.toAccount());
        else accounts.save(new EmployeeBankAccount(p.employeeId(), p.toAccount()));
    }

    @Override
    public String viewPermission() {
        return PmsPermissions.EMPLOYEE_BANK;
    }

    private BankAccountSnapshot current(BankAccountChange p) {
        return accounts.findByEmployeeId(p.employeeId())
                .map(BankAccountSnapshot::of)
                .orElse(null);
    }
}
