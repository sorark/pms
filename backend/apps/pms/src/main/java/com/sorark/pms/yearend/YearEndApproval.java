package com.sorark.pms.yearend;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.yearend.YearEndDtos.YearEndPayload;
import com.sorark.raku.system.approval.Applicant;
import com.sorark.raku.system.approval.ApprovalContext;
import com.sorark.raku.system.approval.ApprovalHandler;
import com.sorark.raku.system.approval.ApprovalStepDef;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * 年末調整の申告の提出（承認申請）。本人（または人事の代理入力）が提出し、人事（payroll:edit）が承認すると確定する。
 * 承認中は入力できず、差し戻されたら修正して再提出する。
 */
@Component
class YearEndApproval implements ApprovalHandler<YearEndPayload> {

    static final String TYPE = "yearend.declaration";

    private final YearEndService service;

    YearEndApproval(YearEndService service) {
        this.service = service;
    }

    static String subjectKey(UUID declarationId) {
        return "yearend:" + declarationId;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<YearEndPayload> payloadType() {
        return YearEndPayload.class;
    }

    @Override
    public void validate(YearEndPayload p, Applicant applicant) {
        service.checkSubmittable(p);
    }

    @Override
    public String summary(YearEndPayload p, Applicant applicant) {
        return service.summary(p);
    }

    @Override
    public List<ApprovalStepDef> route(YearEndPayload p, Applicant applicant) {
        return List.of(ApprovalStepDef.permission("approval.step.hr", PmsPermissions.PAYROLL_EDIT));
    }

    @Override
    public String subjectKey(YearEndPayload p, Applicant applicant) {
        return subjectKey(p.declarationId());
    }

    @Override
    public void onApproved(YearEndPayload p, ApprovalContext context) {
        service.approved(p, context.approverId());
    }

    @Override
    public String viewPermission() {
        return PmsPermissions.PAYROLL_VIEW;
    }
}
