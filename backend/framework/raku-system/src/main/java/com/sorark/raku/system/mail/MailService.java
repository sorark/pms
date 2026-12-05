package com.sorark.raku.system.mail;

import com.sorark.raku.system.job.JobDtos.JobResponse;
import com.sorark.raku.system.job.JobOptions;
import com.sorark.raku.system.job.JobService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 发送邮件：作为后台任务发送（{@link MailJob}），调用方不等待 SMTP；连接失败等按
 * raku.system.mail.max-attempts 自动重试，结果在任务中心查看。
 *
 * <pre>{@code
 * mail.send(MailRequest.of(customer.getEmail(), "标题", "正文"));
 * }</pre>
 *
 * 在业务事务中调用时，事务提交后才会发送（回滚则不发送）。
 */
@Service
public class MailService {

    private final JobService jobs;

    MailService(JobService jobs) {
        this.jobs = jobs;
    }

    @Transactional
    public JobResponse send(MailRequest request) {
        return send(request, JobOptions.DEFAULT);
    }

    /** options 为 {@link JobOptions#SYSTEM} 时作为系统任务发送（不显示在操作人的任务中心） */
    @Transactional
    public JobResponse send(MailRequest request, JobOptions options) {
        if (request.to().isEmpty()) throw new IllegalArgumentException("mail recipient required");
        return jobs.submit(MailJob.TYPE, request, options);
    }
}
