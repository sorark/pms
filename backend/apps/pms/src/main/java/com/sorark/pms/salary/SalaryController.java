package com.sorark.pms.salary;

import com.sorark.pms.salary.SalaryDtos.ResidentTaxRequest;
import com.sorark.pms.salary.SalaryDtos.ResidentTaxResponse;
import com.sorark.pms.salary.SalaryDtos.SalaryListQuery;
import com.sorark.pms.salary.SalaryDtos.SalaryListRow;
import com.sorark.pms.salary.SalaryDtos.SalaryRequest;
import com.sorark.pms.salary.SalaryDtos.SalaryResponse;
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
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 給与マスタ・住民税・給与一覧（参照 payroll:view、編集 payroll:edit） */
@RestController
public class SalaryController {

    private final SalaryService salaries;
    private final ResidentTaxService residentTaxes;

    public SalaryController(SalaryService salaries, ResidentTaxService residentTaxes) {
        this.salaries = salaries;
        this.residentTaxes = residentTaxes;
    }

    @GetMapping("/api/salaries")
    @PreAuthorize("hasAuthority('payroll:view')")
    public PageResult<SalaryListRow> overview(@ParameterObject SalaryListQuery query) {
        return salaries.overview(query);
    }

    @GetMapping("/api/employees/{employeeId}/salaries")
    @PreAuthorize("hasAuthority('payroll:view')")
    public List<SalaryResponse> list(@PathVariable UUID employeeId) {
        return salaries.list(employeeId);
    }

    @PostMapping("/api/employees/{employeeId}/salaries")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "salary.create", target = "salary")
    public SalaryResponse create(@PathVariable UUID employeeId, @Valid @RequestBody SalaryRequest request) {
        return salaries.create(employeeId, request);
    }

    @PutMapping("/api/employees/{employeeId}/salaries/{id}")
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "salary.update", target = "salary")
    public SalaryResponse update(
            @PathVariable UUID employeeId, @PathVariable UUID id, @Valid @RequestBody SalaryRequest request) {
        return salaries.update(employeeId, id, request);
    }

    @DeleteMapping("/api/employees/{employeeId}/salaries/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "salary.delete", target = "salary")
    public void delete(@PathVariable UUID employeeId, @PathVariable UUID id, @RequestParam long version) {
        salaries.delete(employeeId, id, version);
    }

    @GetMapping("/api/employees/{employeeId}/resident-taxes")
    @PreAuthorize("hasAuthority('payroll:view')")
    public List<ResidentTaxResponse> residentTaxes(@PathVariable UUID employeeId) {
        return residentTaxes.list(employeeId);
    }

    @PostMapping("/api/employees/{employeeId}/resident-taxes")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "residentTax.create", target = "residentTax")
    public ResidentTaxResponse createResidentTax(
            @PathVariable UUID employeeId, @Valid @RequestBody ResidentTaxRequest request) {
        return residentTaxes.create(employeeId, request);
    }

    @PutMapping("/api/employees/{employeeId}/resident-taxes/{id}")
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "residentTax.update", target = "residentTax")
    public ResidentTaxResponse updateResidentTax(
            @PathVariable UUID employeeId, @PathVariable UUID id, @Valid @RequestBody ResidentTaxRequest request) {
        return residentTaxes.update(employeeId, id, request);
    }

    @DeleteMapping("/api/employees/{employeeId}/resident-taxes/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('payroll:edit')")
    @AuditLog(value = "residentTax.delete", target = "residentTax")
    public void deleteResidentTax(@PathVariable UUID employeeId, @PathVariable UUID id, @RequestParam long version) {
        residentTaxes.delete(employeeId, id, version);
    }
}
