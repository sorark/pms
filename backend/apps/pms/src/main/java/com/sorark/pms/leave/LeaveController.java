package com.sorark.pms.leave;

import com.sorark.pms.leave.LeaveDtos.LeaveDetail;
import com.sorark.pms.leave.LeaveDtos.LeaveGrantRequest;
import com.sorark.pms.leave.LeaveDtos.LeaveQuery;
import com.sorark.pms.leave.LeaveDtos.LeaveRow;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/leaves")
public class LeaveController {

    private final LeaveService service;

    public LeaveController(LeaveService service) {
        this.service = service;
    }

    /** 年休一覧（在籍している正社員・契約社員） */
    @GetMapping
    @PreAuthorize("hasAuthority('leave:view')")
    public PageResult<LeaveRow> list(@ParameterObject LeaveQuery query) {
        return service.list(query);
    }

    /** 自分の年休（登录即可） */
    @GetMapping("/me")
    public LeaveDetail mine() {
        return service.mine();
    }

    /** 社員の年休（本人または leave:view） */
    @GetMapping("/{employeeId}")
    public LeaveDetail get(@PathVariable UUID employeeId) {
        return service.get(employeeId);
    }

    /** 手動の付与（導入時の残日数・特別な付与など） */
    @PostMapping("/{employeeId}/grants")
    @PreAuthorize("hasAuthority('leave:edit')")
    @AuditLog(value = "leaveGrant.create", target = "leaveGrant")
    public LeaveDetail addGrant(@PathVariable UUID employeeId, @Valid @RequestBody LeaveGrantRequest request) {
        return service.addGrant(employeeId, request);
    }

    @PutMapping("/grants/{id}")
    @PreAuthorize("hasAuthority('leave:edit')")
    @AuditLog(value = "leaveGrant.update", target = "leaveGrant")
    public LeaveDetail updateGrant(@PathVariable UUID id, @Valid @RequestBody LeaveGrantRequest request) {
        return service.updateGrant(id, request);
    }

    /** 手動の付与の削除（自動付与は削除できない、日数を調整する） */
    @DeleteMapping("/grants/{id}")
    @PreAuthorize("hasAuthority('leave:edit')")
    @AuditLog(value = "leaveGrant.delete", target = "leaveGrant")
    public LeaveDetail deleteGrant(@PathVariable UUID id, @RequestParam long version) {
        return service.deleteGrant(id, version);
    }
}
