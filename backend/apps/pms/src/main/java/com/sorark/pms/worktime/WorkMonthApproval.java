package com.sorark.pms.worktime;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthPayload;
import com.sorark.raku.system.approval.Applicant;
import com.sorark.raku.system.approval.ApprovalContext;
import com.sorark.raku.system.approval.ApprovalHandler;
import com.sorark.raku.system.approval.ApprovalStepDef;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * 作業表の提出（承認申請）。本人（または代理入力の担当）が提出し、承認者（worktime:approve）が承認すると承認済みになる。
 * 承認中は入力できず、差し戻されたら修正して再提出する。
 */
@Component
class WorkMonthApproval implements ApprovalHandler<WorkMonthPayload> {

    static final String TYPE = "worktime.month";

    private final WorkTimeService service;

    WorkMonthApproval(WorkTimeService service) {
        this.service = service;
    }

    static String subjectKey(UUID workMonthId) {
        return "worktime:" + workMonthId;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<WorkMonthPayload> payloadType() {
        return WorkMonthPayload.class;
    }

    @Override
    public void validate(WorkMonthPayload p, Applicant applicant) {
        service.checkSubmittable(p);
    }

    @Override
    public String summary(WorkMonthPayload p, Applicant applicant) {
        return service.summary(p);
    }

    @Override
    public List<ApprovalStepDef> route(WorkMonthPayload p, Applicant applicant) {
        return List.of(ApprovalStepDef.permission("approval.step.worktimeApprover", PmsPermissions.WORKTIME_APPROVE));
    }

    @Override
    public String subjectKey(WorkMonthPayload p, Applicant applicant) {
        return subjectKey(p.workMonthId());
    }

    @Override
    public void onApproved(WorkMonthPayload p, ApprovalContext context) {
        service.approved(p, context.approverId());
    }

    @Override
    public String viewPermission() {
        return PmsPermissions.WORKTIME_VIEW;
    }
}
