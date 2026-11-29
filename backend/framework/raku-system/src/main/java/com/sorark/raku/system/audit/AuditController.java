package com.sorark.raku.system.audit;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.audit.AuditDtos.AuditChangeResponse;
import com.sorark.raku.system.audit.AuditDtos.AuditLogQuery;
import com.sorark.raku.system.audit.AuditDtos.AuditLogResponse;
import java.util.List;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/system")
@PreAuthorize("hasAuthority('system:audit:view')")
public class AuditController {

    private final AuditService service;

    public AuditController(AuditService service) {
        this.service = service;
    }

    @GetMapping("/audit-logs")
    public PageResult<AuditLogResponse> list(@ParameterObject AuditLogQuery query) {
        return service.list(query);
    }

    @GetMapping("/audit-logs/{id}/changes")
    public List<AuditChangeResponse> changesOfLog(@PathVariable UUID id) {
        return service.changesOfLog(id);
    }

    /** 某条数据的修改历史，如 /api/system/audit-changes?entityType=customer&entityId=... */
    @GetMapping("/audit-changes")
    public List<AuditChangeResponse> history(@RequestParam String entityType, @RequestParam String entityId) {
        return service.history(entityType, entityId);
    }
}
