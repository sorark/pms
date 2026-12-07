package com.sorark.pms.company;

import com.sorark.pms.company.CompanyDtos.CompanyRequest;
import com.sorark.pms.company.CompanyDtos.CompanyResponse;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** 自社情報：参照はログインしていれば可（請求書の表示・印刷に使う）、変更は company:edit。 */
@RestController
@RequestMapping("/api/company")
public class CompanyController {

    private final CompanyService service;

    public CompanyController(CompanyService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("isAuthenticated()")
    public CompanyResponse get() {
        return service.get();
    }

    @PutMapping
    @PreAuthorize("hasAuthority('company:edit')")
    @AuditLog(value = "company.update", target = "company")
    public CompanyResponse save(@Valid @RequestBody CompanyRequest request) {
        return service.save(request);
    }
}
