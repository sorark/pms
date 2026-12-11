package com.sorark.pms.payable;

import com.sorark.pms.payable.SupplierPaymentDtos.OpenBillResponse;
import com.sorark.pms.payable.SupplierPaymentDtos.SupplierPaymentBatchRequest;
import com.sorark.pms.payable.SupplierPaymentDtos.SupplierPaymentQuery;
import com.sorark.pms.payable.SupplierPaymentDtos.SupplierPaymentRequest;
import com.sorark.pms.payable.SupplierPaymentDtos.SupplierPaymentResponse;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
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

/** 支払（協力会社への支払）・消込・全銀データ（参照 payable:view、登録・変更・削除 payable:edit）。 */
@RestController
@RequestMapping("/api/supplier-payments")
public class SupplierPaymentController {

    private final SupplierPaymentService service;
    private final ZenginService zengin;

    public SupplierPaymentController(SupplierPaymentService service, ZenginService zengin) {
        this.service = service;
        this.zengin = zengin;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('payable:view')")
    public PageResult<SupplierPaymentResponse> list(@ParameterObject SupplierPaymentQuery query) {
        return service.list(query);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('payable:view')")
    public SupplierPaymentResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('payable:edit')")
    @AuditLog(value = "supplierPayment.create", target = "supplierPayment")
    public SupplierPaymentResponse create(@Valid @RequestBody SupplierPaymentRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('payable:edit')")
    @AuditLog(value = "supplierPayment.update", target = "supplierPayment")
    public SupplierPaymentResponse update(@PathVariable UUID id, @Valid @RequestBody SupplierPaymentRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('payable:edit')")
    @AuditLog(value = "supplierPayment.delete", target = "supplierPayment")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }

    /** 一括支払登録：選んだ仕入の残高を仕入先ごとに一回の振込として登録する */
    @PostMapping("/batch")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('payable:edit')")
    @AuditLog(value = "supplierPayment.batch", target = "supplierPayment")
    public List<SupplierPaymentResponse> batch(@Valid @RequestBody SupplierPaymentBatchRequest request) {
        return service.batch(request);
    }

    /** 消込できる仕入（paymentId は編集中の支払：その消込を残高に戻す） */
    @GetMapping("/open-bills")
    @PreAuthorize("hasAuthority('payable:edit')")
    public List<OpenBillResponse> openBills(
            @RequestParam UUID partnerId, @RequestParam(required = false) UUID paymentId) {
        return service.openBills(partnerId, paymentId);
    }

    /** 全銀協フォーマットの総合振込データ（Shift_JIS）。振込口座を含むので partner:bank も必要 */
    @GetMapping("/zengin")
    @PreAuthorize("hasAuthority('payable:edit') and hasAuthority('partner:bank')")
    @AuditLog(value = "supplierPayment.zengin", target = "supplierPayment")
    public ResponseEntity<byte[]> zengin(@RequestParam List<UUID> ids) {
        var file = zengin.transferFile(ids);
        return ResponseEntity.ok()
                .header(
                        HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment()
                                .filename(file.filename())
                                .build()
                                .toString())
                .contentType(new MediaType("text", "plain", java.nio.charset.Charset.forName("Shift_JIS")))
                .body(file.content());
    }
}
