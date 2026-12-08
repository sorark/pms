package com.sorark.pms.invoice;

import com.sorark.pms.invoice.InvoiceDeliveryDtos.DeliveryRecordRequest;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.InvoiceDeliveryResponse;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.InvoiceMailRequest;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.MailDraft;
import com.sorark.pms.invoice.InvoiceDtos.CandidateResponse;
import com.sorark.pms.invoice.InvoiceDtos.GenerateRequest;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceCancelRequest;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceQuery;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceRequest;
import com.sorark.pms.invoice.InvoiceDtos.InvoiceResponse;
import com.sorark.pms.invoice.InvoiceDtos.IssueRequest;
import com.sorark.pms.invoice.InvoiceDtos.IssueResubmitRequest;
import com.sorark.pms.invoice.InvoiceDtos.OrderBillingResponse;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.job.JobDtos.JobResponse;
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
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 請求書（参照 invoice:view、下書きの作成・編集・削除 invoice:edit、確定申請 invoice:edit、承認・取消 invoice:issue）。 */
@RestController
@RequestMapping("/api/invoices")
public class InvoiceController {

    private final InvoiceService service;
    private final InvoiceDeliveryService deliveries;

    public InvoiceController(InvoiceService service, InvoiceDeliveryService deliveries) {
        this.service = service;
        this.deliveries = deliveries;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('invoice:view')")
    public PageResult<InvoiceResponse> list(@ParameterObject InvoiceQuery query) {
        return service.list(query);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('invoice:view')")
    public InvoiceResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('invoice:edit')")
    @AuditLog(value = "invoice.create", target = "invoice")
    public InvoiceResponse create(@Valid @RequestBody InvoiceRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('invoice:edit')")
    @AuditLog(value = "invoice.update", target = "invoice")
    public InvoiceResponse update(@PathVariable UUID id, @Valid @RequestBody InvoiceRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('invoice:edit')")
    @AuditLog(value = "invoice.delete", target = "invoice")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }

    /** 確定申請（経理担当の承認で確定する）。承認・差し戻し等は /api/approvals */
    @PostMapping("/issue-requests")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('invoice:edit')")
    @AuditLog(value = "approval.submit", target = "approval")
    public ApprovalResponse submitIssue(@Valid @RequestBody IssueRequest request) {
        return service.submitIssue(request);
    }

    /** 差し戻し後、請求書を修正して再申請 */
    @PutMapping("/issue-requests/{approvalId}")
    @PreAuthorize("hasAuthority('invoice:edit')")
    @AuditLog(value = "approval.resubmit", target = "approval")
    public ApprovalResponse resubmitIssue(
            @PathVariable UUID approvalId, @Valid @RequestBody IssueResubmitRequest request) {
        return service.resubmitIssue(approvalId, request.version());
    }

    /** 確定した請求書の取消（理由必須、営業担当に通知） */
    @PostMapping("/{id}/cancel")
    @PreAuthorize("hasAuthority('invoice:issue')")
    @AuditLog(value = "invoice.cancel", target = "invoice")
    public InvoiceResponse cancel(@PathVariable UUID id, @Valid @RequestBody InvoiceCancelRequest request) {
        return service.cancel(id, request);
    }

    /** PDF（ブラウザで開く）。確定した請求書は確定時の原本、下書きは透かし入りのプレビュー */
    @GetMapping(value = "/{id}/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    @PreAuthorize("hasAuthority('invoice:view')")
    public ResponseEntity<byte[]> pdf(@PathVariable UUID id) {
        var pdf = service.pdf(id);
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

    /** メール送信画面の初期値（宛先・CC・件名・本文・添付ファイル名） */
    @GetMapping("/{id}/mail-draft")
    @PreAuthorize("hasAuthority('invoice:issue')")
    public MailDraft mailDraft(@PathVariable UUID id) {
        return deliveries.mailDraft(id);
    }

    /** 確定時の PDF を添付してメールで送る（後台任务） */
    @PostMapping("/{id}/mail")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @PreAuthorize("hasAuthority('invoice:issue')")
    @AuditLog(value = "invoice.mail", target = "invoice")
    public JobResponse mail(@PathVariable UUID id, @Valid @RequestBody InvoiceMailRequest request) {
        return deliveries.sendMail(id, request);
    }

    /** 送付記録（新しい順） */
    @GetMapping("/{id}/deliveries")
    @PreAuthorize("hasAuthority('invoice:view')")
    public List<InvoiceDeliveryResponse> deliveries(@PathVariable UUID id) {
        return deliveries.list(id);
    }

    /** 郵送・手渡しの記録 */
    @PostMapping("/{id}/deliveries")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('invoice:issue')")
    @AuditLog(value = "invoice.deliver", target = "invoice")
    public InvoiceDeliveryResponse recordDelivery(
            @PathVariable UUID id, @Valid @RequestBody DeliveryRecordRequest request) {
        return deliveries.record(id, request);
    }

    /** 受注から一括作成の候補（month は yyyy-MM） */
    @GetMapping("/candidates")
    @PreAuthorize("hasAuthority('invoice:edit')")
    public List<CandidateResponse> candidates(@RequestParam String month) {
        return service.candidates(month);
    }

    @PostMapping("/generate")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('invoice:edit')")
    @AuditLog(value = "invoice.generate", target = "invoice")
    public List<InvoiceResponse> generate(@Valid @RequestBody GenerateRequest request) {
        return service.generate(request);
    }

    /** 受注の請求状況 */
    @GetMapping("/order-billing")
    @PreAuthorize("hasAuthority('invoice:view')")
    public OrderBillingResponse orderBilling(@RequestParam UUID orderId) {
        return service.orderBilling(orderId);
    }
}
