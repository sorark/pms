package com.sorark.pms.profit;

import com.sorark.pms.profit.ProfitDtos.ProfitQuery;
import com.sorark.pms.profit.ProfitDtos.ProfitSummary;
import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.job.JobDtos.JobResponse;
import com.sorark.raku.system.job.JobService;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/profits")
public class ProfitController {

    private final ProfitService service;
    private final JobService jobs;

    public ProfitController(ProfitService service, JobService jobs) {
        this.service = service;
        this.jobs = jobs;
    }

    /** 月度粗利（推移・部署別 / 受注別・合計） */
    @GetMapping
    @PreAuthorize("hasAuthority('profit:view')")
    public ProfitSummary summary(@ParameterObject ProfitQuery query) {
        return service.summary(query);
    }

    /** CSV 出力（後台任务）。条件は画面と同じ */
    @PostMapping("/export")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @PreAuthorize("hasAuthority('profit:view')")
    @AuditLog(value = "profit.export", target = "job")
    public JobResponse export(@ParameterObject ProfitQuery query) {
        // 条件の誤りは提交時に返す（任务の失敗にしない）
        service.summary(query);
        return jobs.submit(ProfitExportJob.TYPE, query);
    }
}
