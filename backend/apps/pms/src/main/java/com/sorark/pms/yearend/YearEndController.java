package com.sorark.pms.yearend;

import com.sorark.pms.yearend.YearEndDtos.YearEndQuery;
import com.sorark.pms.yearend.YearEndDtos.YearEndReopenRequest;
import com.sorark.pms.yearend.YearEndDtos.YearEndRequest;
import com.sorark.pms.yearend.YearEndDtos.YearEndResponse;
import com.sorark.pms.yearend.YearEndDtos.YearEndResubmitRequest;
import com.sorark.pms.yearend.YearEndDtos.YearEndRow;
import com.sorark.pms.yearend.YearEndDtos.YearEndSubmitRequest;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 年末調整の申告（本人の入力・提出、人事の一覧・代理入力・差し戻し）。承認・差し戻し等は /api/approvals */
@RestController
@RequestMapping("/api/year-end")
public class YearEndController {

    private final YearEndService service;

    public YearEndController(YearEndService service) {
        this.service = service;
    }

    /** 一覧（社員 × 対象年） */
    @GetMapping
    @PreAuthorize("hasAuthority('payroll:view')")
    public PageResult<YearEndRow> list(@ParameterObject YearEndQuery query) {
        return service.list(query);
    }

    /** 自分の申告（year 省略時は今年） */
    @GetMapping("/mine")
    public YearEndResponse mine(@RequestParam(required = false) Integer year) {
        return service.mine(year);
    }

    @GetMapping("/{id}")
    public YearEndResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @GetMapping("/employees/{employeeId}")
    public YearEndResponse get(@PathVariable UUID employeeId, @RequestParam(required = false) Integer year) {
        return service.get(employeeId, year);
    }

    /** 保存。本人または payroll:edit */
    @PutMapping("/employees/{employeeId}")
    @AuditLog(value = "yearend.update", target = "employee")
    public YearEndResponse save(
            @PathVariable UUID employeeId,
            @RequestParam(required = false) Integer year,
            @Valid @RequestBody YearEndRequest request) {
        return service.save(employeeId, year, request);
    }

    /** 提出（承認申請） */
    @PostMapping("/employees/{employeeId}/approval")
    @ResponseStatus(HttpStatus.CREATED)
    @AuditLog(value = "approval.submit", target = "approval")
    public ApprovalResponse submit(
            @PathVariable UUID employeeId,
            @RequestParam(required = false) Integer year,
            @Valid @RequestBody YearEndSubmitRequest request) {
        return service.submit(employeeId, year, request.version());
    }

    /** 差し戻し後、申告を修正して再提出 */
    @PutMapping("/approvals/{approvalId}")
    @AuditLog(value = "approval.resubmit", target = "approval")
    public ApprovalResponse resubmit(
            @PathVariable UUID approvalId, @Valid @RequestBody YearEndResubmitRequest request) {
        return service.resubmit(approvalId, request.version());
    }

    /** 確定した申告を差し戻す（理由を本人に通知） */
    @PostMapping("/{id}/reopen")
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "yearend.reopen", target = "yearEnd")
    public YearEndResponse reopen(@PathVariable UUID id, @Valid @RequestBody YearEndReopenRequest request) {
        return service.reopen(id, request);
    }
}
