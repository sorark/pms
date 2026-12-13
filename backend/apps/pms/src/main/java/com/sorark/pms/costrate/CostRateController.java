package com.sorark.pms.costrate;

import com.sorark.pms.costrate.CostRateDtos.CostRateRequest;
import com.sorark.pms.costrate.CostRateDtos.CostRateResponse;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.util.List;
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

/** 社員の原価単価（参照・編集とも employee:cost） */
@RestController
@RequestMapping("/api/employees/{employeeId}/cost-rates")
public class CostRateController {

    private final CostRateService service;

    public CostRateController(CostRateService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('employee:cost')")
    public List<CostRateResponse> list(@PathVariable UUID employeeId) {
        return service.list(employeeId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('employee:cost')")
    @AuditLog(value = "costRate.create", target = "costRate")
    public CostRateResponse create(@PathVariable UUID employeeId, @Valid @RequestBody CostRateRequest request) {
        return service.create(employeeId, request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('employee:cost')")
    @AuditLog(value = "costRate.update", target = "costRate")
    public CostRateResponse update(
            @PathVariable UUID employeeId, @PathVariable UUID id, @Valid @RequestBody CostRateRequest request) {
        return service.update(employeeId, id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('employee:cost')")
    @AuditLog(value = "costRate.delete", target = "costRate")
    public void delete(@PathVariable UUID employeeId, @PathVariable UUID id, @RequestParam long version) {
        service.delete(employeeId, id, version);
    }
}
