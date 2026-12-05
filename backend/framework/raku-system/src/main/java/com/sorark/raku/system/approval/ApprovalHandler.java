package com.sorark.raku.system.approval;

import java.util.List;

/**
 * 一种申请（申請種別）。业务系统声明为 Bean，申请画面的接口中调用 {@link ApprovalService#submit} 提交：
 *
 * <pre>{@code
 * @Component
 * class CommuteExpenseApproval implements ApprovalHandler<CommutePayload> {
 *     public String type() { return "expense.commute"; }
 *     public Class<CommutePayload> payloadType() { return CommutePayload.class; }
 *     public String summary(CommutePayload p, Applicant a) { return p.route(); }
 *     public List<ApprovalStepDef> route(CommutePayload p, Applicant a) {
 *         return List.of(
 *                 ApprovalStepDef.users("approval.step.manager", managersOf(a.userId())),
 *                 ApprovalStepDef.permission("approval.step.accounting", "expense:approve"));
 *     }
 *     public void onApproved(CommutePayload p, ApprovalContext ctx) { ... 生成交通费数据 ... }
 * }
 * }</pre>
 *
 * <ul>
 *   <li>申请种类的名称为 {@code approval.type.<type>}，步骤名为 {@link ApprovalStepDef#nameKey()}，在 messages*.properties 中定义
 *   <li>申请人本人不能承认自己的申请；某一步除申请人外没有人能承认时，提交返回 400 {@code error.approvalNoApprover}
 *   <li>差し戻し后申请人修改再申请（{@link ApprovalService#resubmit}），从第 1 步重新开始，路线重新计算
 * </ul>
 *
 * @param <P> 申请内容（record），以 JSON 保存
 */
public interface ApprovalHandler<P> {

    /** 申请种类，全局唯一，如 expense.commute */
    String type();

    Class<P> payloadType();

    /** 提交、再申请时的校验。错误用 ApiException（属于某一项时加 withField，显示在表单项下） */
    default void validate(P payload, Applicant applicant) {}

    /** 一览中显示的概要（不翻译的数据，如对象的名称），最长 200 字 */
    String summary(P payload, Applicant applicant);

    /** 承认路线，至少一步。提交、再申请时计算 */
    List<ApprovalStepDef> route(P payload, Applicant applicant);

    /** 同一对象只允许一个进行中（承认中、差し戻し中）的申请时，返回对象的 key（如 customer:&lt;id&gt;）；默认不限制 */
    default String subjectKey(P payload, Applicant applicant) {
        return null;
    }

    /** 申请时的当前值（承认画面中与申请内容对比），可为空。提交、再申请时保存 */
    default Object snapshot(P payload, Applicant applicant) {
        return null;
    }

    /**
     * 最后一步承认时执行（与承认处理在同一事务中，抛出异常则承认整体取消）。
     * 申请后对象已被他人修改时，抛出 {@code ApiException.conflict("error.approvalTargetChanged")}，承认人可差し戻し。
     */
    void onApproved(P payload, ApprovalContext context);

    /** 可查看这种申请全部记录的权限（担当者用）；默认没有，只有 system:approval:view 能查看全部 */
    default String viewPermission() {
        return null;
    }
}
