package com.sorark.pms.payment;

import com.sorark.pms.payment.PaymentDtos.OpenInvoiceResponse;
import com.sorark.pms.payment.PaymentDtos.PaymentQuery;
import com.sorark.pms.payment.PaymentDtos.PaymentRequest;
import com.sorark.pms.payment.PaymentDtos.PaymentResponse;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.HttpStatus;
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

/** 入金・消込（参照 invoice:view、登録・変更・削除 payment:edit）。 */
@RestController
@RequestMapping("/api/payments")
public class PaymentController {

    private final PaymentService service;

    public PaymentController(PaymentService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('invoice:view')")
    public PageResult<PaymentResponse> list(@ParameterObject PaymentQuery query) {
        return service.list(query);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('invoice:view')")
    public PaymentResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('payment:edit')")
    @AuditLog(value = "payment.create", target = "payment")
    public PaymentResponse create(@Valid @RequestBody PaymentRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('payment:edit')")
    @AuditLog(value = "payment.update", target = "payment")
    public PaymentResponse update(@PathVariable UUID id, @Valid @RequestBody PaymentRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('payment:edit')")
    @AuditLog(value = "payment.delete", target = "payment")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }

    /** 消込できる請求書（paymentId は編集中の入金：その消込を残高に戻す） */
    @GetMapping("/open-invoices")
    @PreAuthorize("hasAuthority('payment:edit')")
    public List<OpenInvoiceResponse> openInvoices(
            @RequestParam UUID partnerId, @RequestParam(required = false) UUID paymentId) {
        return service.openInvoices(partnerId, paymentId);
    }
}
