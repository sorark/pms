package com.sorark.pms.worktime;

import com.sorark.pms.worktime.WorkActuals.OrderActualRow;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthQuery;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthRequest;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthResponse;
import com.sorark.pms.worktime.WorkTimeDtos.WorkMonthRow;
import com.sorark.pms.worktime.WorkTimeDtos.WorkRemindRequest;
import com.sorark.pms.worktime.WorkTimeDtos.WorkRemindResponse;
import com.sorark.pms.worktime.WorkTimeDtos.WorkReopenRequest;
import com.sorark.pms.worktime.WorkTimeDtos.WorkResubmitRequest;
import com.sorark.pms.worktime.WorkTimeDtos.WorkSubmitRequest;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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

/**
 * 作業時間。本人の作業表はログインのみ（権限不要、BP・個人事業主を含む）、他人の分は worktime:view（参照）/
 * worktime:edit（代理入力）/ worktime:approve（承認・差し戻し）。権限の判定は Service で行う。承認は /api/approvals から。
 */
@RestController
@RequestMapping("/api/work-months")
public class WorkTimeController {

    private final WorkTimeService service;
    private final WorkActuals actuals;
    private final WorkReportService reports;

    public WorkTimeController(WorkTimeService service, WorkActuals actuals, WorkReportService reports) {
        this.service = service;
        this.actuals = actuals;
        this.reports = reports;
    }

    /**
     * 作業報告書 PDF（ブラウザで開く）。orderLineId を指定すると顧客宛て（その明細の作業だけ）、省略すると社内用。
     * 承認前は透かし「未承認」入り。閲覧できる人（本人・worktime:view・worktime:approve）
     */
    @GetMapping(value = "/{id}/report", produces = MediaType.APPLICATION_PDF_VALUE)
    public ResponseEntity<byte[]> report(@PathVariable UUID id, @RequestParam(required = false) UUID orderLineId) {
        var pdf = reports.report(id, orderLineId);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.inline()
                                .filename(pdf.filename(), StandardCharsets.UTF_8)
                                .build()
                                .toString())
                .body(pdf.content());
    }

    /** 受注の作業実績（月 × 明細 × 社員、承認済みかどうか別、新しい月から）。受注詳細に表示する */
    @GetMapping("/order-actuals")
    @PreAuthorize("hasAuthority('order:view') and (hasAuthority('worktime:view') or hasAuthority('worktime:approve'))")
    public List<OrderActualRow> orderActuals(@RequestParam UUID orderId) {
        return actuals.ofOrder(orderId);
    }

    /** 作業時間一覧（社員 × 対象月） */
    @GetMapping
    @PreAuthorize("hasAuthority('worktime:view') or hasAuthority('worktime:approve')")
    public PageResult<WorkMonthRow> list(@ParameterObject WorkMonthQuery query) {
        return service.list(query);
    }

    /** 自分の作業表（month は yyyy-MM、省略時は今月） */
    @GetMapping("/mine")
    public WorkMonthResponse mine(@RequestParam(required = false) String month) {
        return service.mine(month);
    }

    @GetMapping("/{id}")
    public WorkMonthResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @GetMapping("/employees/{employeeId}")
    public WorkMonthResponse get(@PathVariable UUID employeeId, @RequestParam(required = false) String month) {
        return service.get(employeeId, month);
    }

    /** 保存（その月の明細を丸ごと入れ替え）。本人または worktime:edit */
    @PutMapping("/employees/{employeeId}")
    @AuditLog(value = "worktime.update", target = "employee")
    public WorkMonthResponse save(
            @PathVariable UUID employeeId, @RequestParam String month, @Valid @RequestBody WorkMonthRequest request) {
        return service.save(employeeId, month, request);
    }

    /** 提出（承認申請）。承認・差し戻し等は /api/approvals */
    @PostMapping("/employees/{employeeId}/approval")
    @ResponseStatus(HttpStatus.CREATED)
    @AuditLog(value = "approval.submit", target = "approval")
    public ApprovalResponse submit(
            @PathVariable UUID employeeId, @RequestParam String month, @Valid @RequestBody WorkSubmitRequest request) {
        return service.submit(employeeId, month, request.version());
    }

    /** 差し戻し後、作業表を修正して再提出 */
    @PutMapping("/approvals/{approvalId}")
    @AuditLog(value = "approval.resubmit", target = "approval")
    public ApprovalResponse resubmit(@PathVariable UUID approvalId, @Valid @RequestBody WorkResubmitRequest request) {
        return service.resubmit(approvalId, request.version());
    }

    /** 対象月の未提出者（差し戻しを含む）に提出を促す通知・メールを送る */
    @PostMapping("/remind")
    @PreAuthorize("hasAuthority('worktime:view') or hasAuthority('worktime:approve')")
    @AuditLog(value = "worktime.remind", target = "workMonth")
    public WorkRemindResponse remind(@Valid @RequestBody WorkRemindRequest request) {
        return new WorkRemindResponse(service.remind(request));
    }

    /** 承認済みの作業表を差し戻す（理由を本人に通知） */
    @PostMapping("/{id}/reopen")
    @PreAuthorize("hasAuthority('worktime:approve')")
    @AuditLog(value = "worktime.reopen", target = "workMonth")
    public WorkMonthResponse reopen(@PathVariable UUID id, @Valid @RequestBody WorkReopenRequest request) {
        return service.reopen(id, request);
    }
}
