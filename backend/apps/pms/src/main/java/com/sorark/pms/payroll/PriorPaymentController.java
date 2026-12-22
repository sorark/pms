package com.sorark.pms.payroll;

import com.sorark.pms.payroll.PriorPaymentDtos.PriorPaymentList;
import com.sorark.pms.payroll.PriorPaymentDtos.PriorPaymentRequest;
import com.sorark.pms.payroll.PriorPaymentDtos.PriorPaymentResponse;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.util.UUID;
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

/** 導入前の給与支払実績（参照 payroll:view、編集 payroll:edit） */
@RestController
@RequestMapping("/api/employees/{employeeId}/prior-payments")
public class PriorPaymentController {

    private final PriorPaymentService service;

    public PriorPaymentController(PriorPaymentService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('payroll:view')")
    public PriorPaymentList list(@PathVariable UUID employeeId, @RequestParam int year) {
        if (year < 2000 || year > 2100) throw ApiException.badRequest("error.badRequest");
        return service.list(employeeId, year);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "priorPayment.create", target = "priorPayment")
    public PriorPaymentResponse create(@PathVariable UUID employeeId, @Valid @RequestBody PriorPaymentRequest request) {
        return service.create(employeeId, request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "priorPayment.update", target = "priorPayment")
    public PriorPaymentResponse update(
            @PathVariable UUID employeeId, @PathVariable UUID id, @Valid @RequestBody PriorPaymentRequest request) {
        return service.update(employeeId, id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "priorPayment.delete", target = "priorPayment")
    public void delete(@PathVariable UUID employeeId, @PathVariable UUID id, @RequestParam long version) {
        service.delete(employeeId, id, version);
    }
}
