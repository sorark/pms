package com.sorark.raku.system.job;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.job.JobDtos.JobQuery;
import com.sorark.raku.system.job.JobDtos.JobResponse;
import com.sorark.raku.system.job.JobDtos.RecentJobs;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 任务的查询与取消（登录即可使用，只能操作自己提交的任务；他人的任务需要 system:job:view / system:job:edit）。
 * 提交任务的接口由各业务模块提供（在其中检查业务权限）。
 */
@RestController
@RequestMapping("/api/jobs")
public class JobController {

    private final JobService service;

    public JobController(JobService service) {
        this.service = service;
    }

    @GetMapping
    public PageResult<JobResponse> list(@ParameterObject JobQuery query, Authentication auth) {
        return service.list(query, auth);
    }

    /** 任务中心：自己的未结束件数与最近的任务（前端定期调用） */
    @GetMapping("/recent")
    public RecentJobs recent(Authentication auth) {
        return service.recent(auth);
    }

    @GetMapping("/{id}")
    public JobResponse get(@PathVariable UUID id, Authentication auth) {
        return service.get(id, auth);
    }

    @PostMapping("/{id}/cancel")
    @AuditLog(value = "job.cancel", target = "job")
    public JobResponse cancel(@PathVariable UUID id, Authentication auth) {
        return service.cancel(id, auth);
    }
}
