package com.sorark.pms.receivable;

import com.sorark.pms.receivable.ReceivableDtos.ReceivableSummary;
import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.job.JobDtos.JobResponse;
import com.sorark.raku.system.job.JobService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/receivables")
public class ReceivableController {

    private final ReceivableService service;
    private final JobService jobs;

    public ReceivableController(ReceivableService service, JobService jobs) {
        this.service = service;
        this.jobs = jobs;
    }

    /** 売掛金残高（取引先別・年齢別、基準日は今日） */
    @GetMapping
    @PreAuthorize("hasAuthority('invoice:view')")
    public ReceivableSummary summary() {
        return service.summary();
    }

    /** CSV 出力（後台任务） */
    @PostMapping("/export")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @PreAuthorize("hasAuthority('invoice:view')")
    @AuditLog(value = "receivable.export", target = "job")
    public JobResponse export() {
        return jobs.submit(ReceivableExportJob.TYPE, null);
    }
}
