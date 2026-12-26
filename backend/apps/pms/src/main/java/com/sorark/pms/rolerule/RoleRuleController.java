package com.sorark.pms.rolerule;

import com.sorark.pms.employee.EmployeeType;
import com.sorark.pms.rolerule.RoleRuleDtos.MatchedRole;
import com.sorark.pms.rolerule.RoleRuleDtos.RoleRuleRequest;
import com.sorark.pms.rolerule.RoleRuleDtos.RoleRuleResponse;
import com.sorark.pms.rolerule.RoleRuleDtos.RuleConditionsRequest;
import com.sorark.pms.rolerule.RoleRuleDtos.RuleMember;
import com.sorark.raku.core.error.ApiException;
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

/** 権限ルール。維持はロール管理と同じ権限（system:role:view / edit）。 */
@RestController
@RequestMapping("/api/role-rules")
public class RoleRuleController {

    private final RoleRuleService service;

    public RoleRuleController(RoleRuleService service) {
        this.service = service;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('system:role:view')")
    public List<RoleRuleResponse> list() {
        return service.list();
    }

    @GetMapping("/{id}/members")
    @PreAuthorize("hasAuthority('system:role:view')")
    public List<RuleMember> members(@PathVariable UUID id) {
        return service.members(id);
    }

    /** 部署・役職・社員種別で自動付与されるロール（社員登録・アカウント作成画面の表示用。ロール一覧と同じ権限） */
    @GetMapping("/matched-roles")
    @PreAuthorize("hasAnyAuthority('system:role:view', 'system:user:view')")
    public List<MatchedRole> matchedRoles(
            @RequestParam(required = false) UUID deptId,
            @RequestParam(required = false) UUID positionId,
            @RequestParam(required = false) String employeeType) {
        EmployeeType type;
        try {
            type = employeeType == null || employeeType.isBlank() ? null : EmployeeType.from(employeeType);
        } catch (IllegalArgumentException e) {
            throw ApiException.badRequest("error.badRequest");
        }
        return service.matchedRoles(deptId, positionId, type);
    }

    /** 条件に合う対象者の試算（保存しない） */
    @PostMapping("/preview")
    @PreAuthorize("hasAuthority('system:role:view')")
    public List<RuleMember> preview(@RequestBody RuleConditionsRequest request) {
        return service.preview(request.toConditions());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('system:role:edit')")
    @AuditLog(value = "roleRule.create", target = "roleRule")
    public RoleRuleResponse create(@Valid @RequestBody RoleRuleRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('system:role:edit')")
    @AuditLog(value = "roleRule.update", target = "roleRule")
    public RoleRuleResponse update(@PathVariable UUID id, @Valid @RequestBody RoleRuleRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('system:role:edit')")
    @AuditLog(value = "roleRule.delete", target = "roleRule")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }
}
