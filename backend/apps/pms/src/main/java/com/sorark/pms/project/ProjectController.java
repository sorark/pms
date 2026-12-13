package com.sorark.pms.project;

import com.sorark.pms.project.ProjectDtos.ProjectQuery;
import com.sorark.pms.project.ProjectDtos.ProjectRequest;
import com.sorark.pms.project.ProjectDtos.ProjectResponse;
import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.audit.AuditLog;
import jakarta.validation.Valid;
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

/** プロジェクト（権限 project:view / project:edit）。参照範囲は全社。 */
@RestController
@RequestMapping("/api/projects")
public class ProjectController {

    private final ProjectService service;
    private final ProjectActualsService actuals;

    public ProjectController(ProjectService service, ProjectActualsService actuals) {
        this.service = service;
        this.actuals = actuals;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('project:view')")
    public PageResult<ProjectResponse> list(@ParameterObject ProjectQuery query) {
        return service.list(query);
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('project:view')")
    public ProjectResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    /** 実績：作業時間（作業時間の参照・承認権限）と経費（経費の参照・承認・支払権限）。権限のない部分は null */
    @GetMapping("/{id}/actuals")
    @PreAuthorize("hasAuthority('project:view')")
    public ProjectActualsService.ProjectActuals actuals(@PathVariable UUID id) {
        return actuals.of(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('project:edit')")
    @AuditLog(value = "project.create", target = "project")
    public ProjectResponse create(@Valid @RequestBody ProjectRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('project:edit')")
    @AuditLog(value = "project.update", target = "project")
    public ProjectResponse update(@PathVariable UUID id, @Valid @RequestBody ProjectRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('project:edit')")
    @AuditLog(value = "project.delete", target = "project")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }
}
