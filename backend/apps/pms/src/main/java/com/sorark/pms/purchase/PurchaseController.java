package com.sorark.pms.purchase;

import com.sorark.pms.invoice.InvoiceDeliveryDtos.DeliveryRecordRequest;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.InvoiceDeliveryResponse;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.InvoiceMailRequest;
import com.sorark.pms.invoice.InvoiceDeliveryDtos.MailDraft;
import com.sorark.pms.purchase.PurchaseDtos.MarginResponse;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseQuery;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseRequest;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseResponse;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseResubmitRequest;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseSubmitRequest;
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

/** 発注（権限 purchase:view / purchase:edit、承認は purchase:approve で /api/approvals から）。参照範囲は全社。 */
@RestController
@RequestMapping("/api/purchase-orders")
public class PurchaseController {

    private final PurchaseService service;
    private final PurchaseDeliveryService deliveries;

    public PurchaseController(PurchaseService service, PurchaseDeliveryService deliveries) {
        this.service = service;
        this.deliveries = deliveries;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('purchase:view')")
    public PageResult<PurchaseResponse> list(@ParameterObject PurchaseQuery query) {
        return service.list(query);
    }

    /** 受注の粗利（受注と発注の両方の参照権限が必要） */
    @GetMapping("/margin")
    @PreAuthorize("hasAuthority('purchase:view') and hasAuthority('order:view')")
    public MarginResponse margin(@RequestParam UUID salesOrderId) {
        return service.margin(salesOrderId);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('purchase:view')")
    public PurchaseResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('purchase:edit')")
    @AuditLog(value = "purchase.create", target = "purchase")
    public PurchaseResponse create(@Valid @RequestBody PurchaseRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('purchase:edit')")
    @AuditLog(value = "purchase.update", target = "purchase")
    public PurchaseResponse update(@PathVariable UUID id, @Valid @RequestBody PurchaseRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('purchase:edit')")
    @AuditLog(value = "purchase.delete", target = "purchase")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }

    /** 承認申請（承認されると発注済み）。承認・差し戻し等は /api/approvals */
    @PostMapping("/{id}/approval")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('purchase:edit')")
    @AuditLog(value = "approval.submit", target = "approval")
    public ApprovalResponse submit(@PathVariable UUID id, @Valid @RequestBody PurchaseSubmitRequest request) {
        return service.submit(id, request.version());
    }

    /** 差し戻し後、発注を修正して再申請 */
    @PutMapping("/approvals/{approvalId}")
    @PreAuthorize("hasAuthority('purchase:edit')")
    @AuditLog(value = "approval.resubmit", target = "approval")
    public ApprovalResponse resubmit(
            @PathVariable UUID approvalId, @Valid @RequestBody PurchaseResubmitRequest request) {
        return service.resubmit(approvalId, request.version());
    }

    /** 注文書 PDF（ブラウザで開く）。承認済みは承認時の原本、下書きは透かし入りのプレビュー */
    @GetMapping(value = "/{id}/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    @PreAuthorize("hasAuthority('purchase:view')")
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
    @PreAuthorize("hasAuthority('purchase:edit')")
    public MailDraft mailDraft(@PathVariable UUID id) {
        return deliveries.mailDraft(id);
    }

    /** 承認時の注文書 PDF を添付してメールで送る（後台任务） */
    @PostMapping("/{id}/mail")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @PreAuthorize("hasAuthority('purchase:edit')")
    @AuditLog(value = "purchase.mail", target = "purchase")
    public JobResponse mail(@PathVariable UUID id, @Valid @RequestBody InvoiceMailRequest request) {
        return deliveries.sendMail(id, request);
    }

    /** 送付記録（新しい順） */
    @GetMapping("/{id}/deliveries")
    @PreAuthorize("hasAuthority('purchase:view')")
    public List<InvoiceDeliveryResponse> deliveries(@PathVariable UUID id) {
        return deliveries.list(id);
    }

    /** 郵送・手渡しの記録 */
    @PostMapping("/{id}/deliveries")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('purchase:edit')")
    @AuditLog(value = "purchase.deliver", target = "purchase")
    public InvoiceDeliveryResponse recordDelivery(
            @PathVariable UUID id, @Valid @RequestBody DeliveryRecordRequest request) {
        return deliveries.record(id, request);
    }
}
