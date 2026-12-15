package com.sorark.pms.expense;

import com.sorark.pms.expense.TravelRuleDtos.TravelRuleRequest;
import com.sorark.pms.expense.TravelRuleDtos.TravelRuleResponse;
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

/** 旅費規程。参照はログインのみ（旅費交通費の入力画面で日当を表示する）、登録・修正・削除は経理（expense:pay） */
@RestController
@RequestMapping("/api/travel-rules")
public class TravelRuleController {

    private final TravelRuleService service;

    public TravelRuleController(TravelRuleService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("isAuthenticated()")
    public List<TravelRuleResponse> list() {
        return service.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('expense:pay')")
    @AuditLog(value = "travelRule.create", target = "travelRule")
    public TravelRuleResponse create(@Valid @RequestBody TravelRuleRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('expense:pay')")
    @AuditLog(value = "travelRule.update", target = "travelRule")
    public TravelRuleResponse update(@PathVariable UUID id, @Valid @RequestBody TravelRuleRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('expense:pay')")
    @AuditLog(value = "travelRule.delete", target = "travelRule")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }
}
