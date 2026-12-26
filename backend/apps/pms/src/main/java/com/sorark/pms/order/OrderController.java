package com.sorark.pms.order;

import com.sorark.pms.order.OrderDtos.OrderQuery;
import com.sorark.pms.order.OrderDtos.OrderRequest;
import com.sorark.pms.order.OrderDtos.OrderResponse;
import com.sorark.pms.order.OrderDtos.OrderResubmitRequest;
import com.sorark.pms.order.OrderDtos.OrderSubmitRequest;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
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

/** 受注（権限 order:view / order:edit、承認は order:approve で /api/approvals から）。参照範囲は全社（部署によるデータ範囲はなし）。 */
@RestController
@RequestMapping("/api/orders")
public class OrderController {

    private final OrderService service;

    public OrderController(OrderService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('order:view')")
    public PageResult<OrderResponse> list(@ParameterObject OrderQuery query) {
        return service.list(query);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('order:view')")
    public OrderResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('order:edit')")
    @AuditLog(value = "order.create", target = "order")
    public OrderResponse create(@Valid @RequestBody OrderRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('order:edit')")
    @AuditLog(value = "order.update", target = "order")
    public OrderResponse update(@PathVariable UUID id, @Valid @RequestBody OrderRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('order:edit')")
    @AuditLog(value = "order.delete", target = "order")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }

    /** 承認申請（承認されると受注）。承認・差し戻し等は /api/approvals */
    @PostMapping("/{id}/approval")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('order:edit')")
    @AuditLog(value = "approval.submit", target = "approval")
    public ApprovalResponse submit(@PathVariable UUID id, @Valid @RequestBody OrderSubmitRequest request) {
        return service.submit(id, request.version());
    }

    /** 差し戻し後、受注を修正して再申請 */
    @PutMapping("/approvals/{approvalId}")
    @PreAuthorize("hasAuthority('order:edit')")
    @AuditLog(value = "approval.resubmit", target = "approval")
    public ApprovalResponse resubmit(@PathVariable UUID approvalId, @Valid @RequestBody OrderResubmitRequest request) {
        return service.resubmit(approvalId, request.version());
    }
}
