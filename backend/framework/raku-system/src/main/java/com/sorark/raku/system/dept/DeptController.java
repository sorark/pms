package com.sorark.raku.system.dept;

import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.dept.DeptDtos.DeptRequest;
import com.sorark.raku.system.dept.DeptDtos.DeptResponse;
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

@RestController
@RequestMapping("/api/system/depts")
public class DeptController {

    private final DeptService service;

    public DeptController(DeptService service) {
        this.service = service;
    }

    /** 全部部门（部门选择器也使用，登录即可访问） */
    @GetMapping
    public List<DeptResponse> list() {
        return service.list();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('system:dept:edit')")
    @AuditLog(value = "dept.create", target = "dept")
    public DeptResponse create(@Valid @RequestBody DeptRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('system:dept:edit')")
    @AuditLog(value = "dept.update", target = "dept")
    public DeptResponse update(@PathVariable UUID id, @Valid @RequestBody DeptRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('system:dept:edit')")
    @AuditLog(value = "dept.delete", target = "dept")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }
}
