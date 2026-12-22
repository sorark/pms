package com.sorark.pms.employee;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.employee.EmployeeChangeDtos.ProfileChange;
import com.sorark.pms.employee.EmployeeChangeDtos.ProfileSnapshot;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.approval.Applicant;
import com.sorark.raku.system.approval.ApprovalContext;
import com.sorark.raku.system.approval.ApprovalHandler;
import com.sorark.raku.system.approval.ApprovalStepDef;
import java.util.List;
import org.springframework.stereotype.Component;

/** 氏名・カナ・ローマ字・生年月日・性別の変更申請。人事担当（employee:edit）が承認すると社員情報に反映。 */
@Component
class ProfileChangeApproval implements ApprovalHandler<ProfileChange> {

    static final String TYPE = "employee.profile";

    private final EmployeeRepository employees;
    private final EmployeeUserSync userSync;

    ProfileChangeApproval(EmployeeRepository employees, EmployeeUserSync userSync) {
        this.employees = employees;
        this.userSync = userSync;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<ProfileChange> payloadType() {
        return ProfileChange.class;
    }

    @Override
    public void validate(ProfileChange p, Applicant applicant) {
        if (ProfileSnapshot.of(find(p)).equals(p.values())) throw ApiException.badRequest("error.profileUnchanged");
    }

    @Override
    public String summary(ProfileChange p, Applicant applicant) {
        var e = find(p);
        return e.getCode() + " " + e.getName();
    }

    @Override
    public List<ApprovalStepDef> route(ProfileChange p, Applicant applicant) {
        return List.of(ApprovalStepDef.permission("approval.step.hr", PmsPermissions.EMPLOYEE_EDIT));
    }

    /** 同じ社員について進行中の申請は 1 件だけ */
    @Override
    public String subjectKey(ProfileChange p, Applicant applicant) {
        return "employee:" + p.employeeId();
    }

    @Override
    public Object snapshot(ProfileChange p, Applicant applicant) {
        return ProfileSnapshot.of(find(p));
    }

    /** 申請後に人事担当が社員情報を変更していた場合は反映しない（差し戻して最新の値で再申請） */
    @Override
    public void onApproved(ProfileChange p, ApprovalContext context) {
        var employee = find(p);
        if (!ProfileSnapshot.of(employee).equals(context.snapshot(ProfileSnapshot.class)))
            throw ApiException.conflict("error.approvalTargetChanged");
        employee.changeProfile(p.name(), p.nameKana(), p.nameRomaji(), p.gender(), p.birthDate());
        userSync.sync(employee, employee.getEmail(), employee.getPhone());
    }

    @Override
    public String viewPermission() {
        return PmsPermissions.EMPLOYEE_EDIT;
    }

    private Employee find(ProfileChange p) {
        return employees.findById(p.employeeId()).orElseThrow(() -> ApiException.notFound("error.employeeNotFound"));
    }
}
