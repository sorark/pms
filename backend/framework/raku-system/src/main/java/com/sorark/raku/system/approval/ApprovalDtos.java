package com.sorark.raku.system.approval;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class ApprovalDtos {

    private ApprovalDtos() {}

    /**
     * 申请（一览）。
     *
     * @param typeName 申请种类的名称（approval.type.&lt;type&gt; 的翻译）
     * @param summary 概要
     * @param stepName 承认中时轮到的步骤名
     * @param submittedAt 最后一次提交（再申请）的时刻
     */
    public record ApprovalResponse(
            UUID id,
            String type,
            String typeName,
            String summary,
            ApprovalStatus status,
            int round,
            @Schema(nullable = true) Integer currentStep,
            @Schema(nullable = true) String stepName,
            UUID applicantId,
            @Schema(nullable = true) String applicantName,
            Instant submittedAt,
            @Schema(nullable = true) Instant completedAt,
            Instant updatedAt,
            long version) {}

    /**
     * 申请详细。
     *
     * @param payload 申请内容（ApprovalHandler 的 payload）
     * @param snapshot 申请时的当前值（对比用）
     * @param steps 当前这一回的承认步骤
     * @param actions 操作记录（全部回，旧的在前）
     * @param canApprove 当前用户可以承认、差し戻し、却下
     * @param canWithdraw 当前用户（申请人）可以取下げ
     * @param canResubmit 当前用户（申请人）可以修改后再申请（差し戻し中）
     */
    public record ApprovalDetail(
            ApprovalResponse request,
            Map<String, Object> payload,
            @Schema(nullable = true) Map<String, Object> snapshot,
            List<StepResponse> steps,
            List<ActionResponse> actions,
            boolean canApprove,
            boolean canWithdraw,
            boolean canResubmit) {}

    /**
     * 承认步骤。
     *
     * @param name 步骤名（翻译后）
     * @param approverNames 指定承认人的姓名（由权限决定的步骤为空）
     * @param actedByName 处理人的姓名
     */
    public record StepResponse(
            int stepNo,
            String name,
            ApprovalStepStatus status,
            List<String> approverNames,
            @Schema(nullable = true) String actedByName,
            @Schema(nullable = true) Instant actedAt,
            @Schema(nullable = true) String comment) {}

    /** 操作记录。stepNo、stepName 在承认、差し戻し、却下时有值 */
    public record ActionResponse(
            int round,
            @Schema(nullable = true) Integer stepNo,
            @Schema(nullable = true) String stepName,
            ApprovalAction action,
            @Schema(nullable = true) String actorName,
            Instant actedAt,
            @Schema(nullable = true) String comment) {}

    /**
     * 申请一览的查询条件。
     *
     * @param status pending / returned / approved / rejected / withdrawn
     * @param keyword 概要或申请人姓名的部分一致
     */
    public record ApprovalQuery(Integer page, Integer pageSize, String type, String status, String keyword) {}

    /**
     * 承认、差し戻し、却下、取下げ。
     *
     * @param version 读取时的版本（乐观锁）
     * @param comment 评论：承认时可省略，差し戻し、却下时必填
     */
    public record ApprovalActionRequest(
            @NotNull Long version, @Size(max = 1000) String comment) {}

    /**
     * 申请种类。
     *
     * @param viewable 当前用户可以查看这种申请的全部记录
     */
    public record ApprovalTypeResponse(String type, String name, boolean viewable) {}

    public record InboxCount(long count) {}

    /** 对象的进行中申请（{@link ApprovalService#active}）：业务画面链接到申请详细 */
    public record ApprovalRef(UUID id, String subjectKey, ApprovalStatus status, long version) {}
}
