package com.sorark.pms.order;

import com.sorark.pms.PmsPermissions;
import com.sorark.pms.dept.DeptApprovers;
import com.sorark.pms.order.OrderDtos.OrderPayload;
import com.sorark.raku.system.approval.Applicant;
import com.sorark.raku.system.approval.ApprovalContext;
import com.sorark.raku.system.approval.ApprovalHandler;
import com.sorark.raku.system.approval.ApprovalStepDef;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * 受注の承認申請。見込みの受注を登録した担当（order:edit）が申請し、受注の部署の承認者（order:approve、DeptApprovers）が承認すると受注になる。
 * 承認中の受注は変更できず、差し戻されたら修正して再申請する。
 */
@Component
class SalesOrderApproval implements ApprovalHandler<OrderPayload> {

    static final String TYPE = "sales.order";

    private final OrderService orders;
    private final DeptApprovers approvers;

    SalesOrderApproval(OrderService orders, DeptApprovers approvers) {
        this.orders = orders;
        this.approvers = approvers;
    }

    static String subjectKey(UUID orderId) {
        return "order:" + orderId;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<OrderPayload> payloadType() {
        return OrderPayload.class;
    }

    @Override
    public void validate(OrderPayload p, Applicant applicant) {
        orders.checkSubmittable(p);
    }

    @Override
    public String summary(OrderPayload p, Applicant applicant) {
        return orders.summary(p);
    }

    @Override
    public List<ApprovalStepDef> route(OrderPayload p, Applicant applicant) {
        return List.of(approvers.step(
                "approval.step.orderApprover",
                PmsPermissions.ORDER_APPROVE,
                orders.approvalDept(p),
                applicant.userId()));
    }

    @Override
    public String subjectKey(OrderPayload p, Applicant applicant) {
        return subjectKey(p.orderId());
    }

    @Override
    public void onApproved(OrderPayload p, ApprovalContext context) {
        orders.approved(p);
    }

    @Override
    public String viewPermission() {
        return PmsPermissions.ORDER_VIEW;
    }
}
