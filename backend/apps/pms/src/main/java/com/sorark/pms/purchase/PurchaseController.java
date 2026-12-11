package com.sorark.pms.purchase;

import com.sorark.pms.purchase.PurchaseDtos.MarginResponse;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseQuery;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseRequest;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseResponse;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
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

/** 発注（権限 purchase:view / purchase:edit）。参照範囲は全社。 */
@RestController
@RequestMapping("/api/purchase-orders")
public class PurchaseController {

    private final PurchaseService service;

    public PurchaseController(PurchaseService service) {
        this.service = service;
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
}
