package com.sorark.pms.employee;

import com.sorark.pms.employee.EmployeeDtos.EmployeeAccountRequest;
import com.sorark.pms.employee.EmployeeDtos.EmployeeOption;
import com.sorark.pms.employee.EmployeeDtos.EmployeeQuery;
import com.sorark.pms.employee.EmployeeDtos.EmployeeRequest;
import com.sorark.pms.employee.EmployeeDtos.EmployeeResponse;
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

@RestController
@RequestMapping("/api/employees")
public class EmployeeController {

    private final EmployeeService service;

    public EmployeeController(EmployeeService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('employee:view')")
    public PageResult<EmployeeResponse> list(@ParameterObject EmployeeQuery query) {
        return service.list(query);
    }

    /** 选择社員的下拉框（取引先の自社担当など）：社員コード・氏名のみ、登录即可 */
    @GetMapping("/options")
    public List<EmployeeOption> options(
            @RequestParam(required = false) String keyword, @RequestParam(required = false) List<UUID> ids) {
        return service.options(keyword, ids);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('employee:view')")
    public EmployeeResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('employee:edit')")
    @AuditLog(value = "employee.create", target = "employee")
    public EmployeeResponse create(@Valid @RequestBody EmployeeRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('employee:edit')")
    @AuditLog(value = "employee.update", target = "employee")
    public EmployeeResponse update(@PathVariable UUID id, @Valid @RequestBody EmployeeRequest request) {
        return service.update(id, request);
    }

    /** 创建登录账号并关联（需要社員编辑和用户编辑两种权限：账号可以分配角色） */
    @PostMapping("/{id}/account")
    @PreAuthorize("hasAuthority('employee:edit') and hasAuthority('system:user:edit')")
    @AuditLog(value = "employee.createAccount", target = "employee")
    public EmployeeResponse createAccount(@PathVariable UUID id, @Valid @RequestBody EmployeeAccountRequest request) {
        return service.createAccount(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('employee:edit')")
    @AuditLog(value = "employee.delete", target = "employee")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }
}
