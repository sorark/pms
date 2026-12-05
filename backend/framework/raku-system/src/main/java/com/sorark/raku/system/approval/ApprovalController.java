package com.sorark.raku.system.approval;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalActionRequest;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalDetail;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalQuery;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalTypeResponse;
import com.sorark.raku.system.approval.ApprovalDtos.InboxCount;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 承认（登录即可，按可见范围过滤）。提交与再申请由业务系统的接口调用 {@link ApprovalService#submit}、
 * {@link ApprovalService#resubmit}。
 */
@RestController
@RequestMapping("/api/approvals")
public class ApprovalController {

    private final ApprovalService service;

    public ApprovalController(ApprovalService service) {
        this.service = service;
    }

    /** 承認待ち：轮到自己承认的申请 */
    @GetMapping("/inbox")
    public PageResult<ApprovalResponse> inbox(@ParameterObject ApprovalQuery query) {
        return service.inbox(query);
    }

    /** 承認待ちの件数（菜单角标，前端定期调用） */
    @GetMapping("/inbox/count")
    public InboxCount inboxCount() {
        return new InboxCount(service.inboxCount());
    }

    /** 処理済み：自己承认、差し戻し、却下过的申请 */
    @GetMapping("/processed")
    public PageResult<ApprovalResponse> processed(@ParameterObject ApprovalQuery query) {
        return service.processed(query);
    }

    /** 申請一覧：自己提交的申请 */
    @GetMapping("/mine")
    public PageResult<ApprovalResponse> mine(@ParameterObject ApprovalQuery query) {
        return service.mine(query);
    }

    /** 全部申请：system:approval:view，或申请种类的查看权限 */
    @GetMapping
    public PageResult<ApprovalResponse> all(@ParameterObject ApprovalQuery query) {
        return service.all(query);
    }

    /** 申请种类（筛选条件的选项） */
    @GetMapping("/types")
    public List<ApprovalTypeResponse> types() {
        return service.types();
    }

    @GetMapping("/{id}")
    public ApprovalDetail get(@PathVariable UUID id) {
        return service.detail(id);
    }

    @PostMapping("/{id}/approve")
    @AuditLog(value = "approval.approve", target = "approval")
    public ApprovalDetail approve(@PathVariable UUID id, @Valid @RequestBody ApprovalActionRequest request) {
        return service.approve(id, request.version(), request.comment());
    }

    /** 差し戻し（必须写理由） */
    @PostMapping("/{id}/return")
    @AuditLog(value = "approval.return", target = "approval")
    public ApprovalDetail returnToApplicant(@PathVariable UUID id, @Valid @RequestBody ApprovalActionRequest request) {
        return service.returnToApplicant(id, request.version(), request.comment());
    }

    /** 却下（必须写理由） */
    @PostMapping("/{id}/reject")
    @AuditLog(value = "approval.reject", target = "approval")
    public ApprovalDetail reject(@PathVariable UUID id, @Valid @RequestBody ApprovalActionRequest request) {
        return service.reject(id, request.version(), request.comment());
    }

    /** 取下げ（申请人） */
    @PostMapping("/{id}/withdraw")
    @AuditLog(value = "approval.withdraw", target = "approval")
    public ApprovalDetail withdraw(@PathVariable UUID id, @Valid @RequestBody ApprovalActionRequest request) {
        return service.withdraw(id, request.version());
    }
}
