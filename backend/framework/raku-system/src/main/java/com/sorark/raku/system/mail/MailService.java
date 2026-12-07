package com.sorark.raku.system.mail;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.file.FileObject;
import com.sorark.raku.system.file.FileService;
import com.sorark.raku.system.job.JobDtos.JobResponse;
import com.sorark.raku.system.job.JobOptions;
import com.sorark.raku.system.job.JobService;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 发送邮件：作为后台任务发送（{@link MailJob}），调用方不等待 SMTP；连接失败等按
 * raku.system.mail.max-attempts 自动重试，结果在任务中心查看。
 *
 * <pre>{@code
 * mail.send(MailRequest.of(customer.getEmail(), "标题", "正文"));
 * mail.send(MailRequest.of(to, "标题", "正文").attach(fileId)); // 附件：文件模块中的文件
 * }</pre>
 *
 * 在业务事务中调用时，事务提交后才会发送（回滚则不发送）。
 */
@Service
public class MailService {

    private final JobService jobs;
    private final FileService files;
    private final RakuSystemProperties properties;

    MailService(JobService jobs, FileService files, RakuSystemProperties properties) {
        this.jobs = jobs;
        this.files = files;
        this.properties = properties;
    }

    @Transactional
    public JobResponse send(MailRequest request) {
        return send(request, JobOptions.DEFAULT);
    }

    /** options 为 {@link JobOptions#SYSTEM} 时作为系统任务发送（不显示在操作人的任务中心） */
    @Transactional
    public JobResponse send(MailRequest request, JobOptions options) {
        if (request.to().isEmpty()) throw new IllegalArgumentException("mail recipient required");
        checkAttachments(request);
        return jobs.submit(MailJob.TYPE, request, options);
    }

    /** 附件的文件都存在，合计大小不超过上限（提交时检查，发送时不再因此失败重试） */
    private void checkAttachments(MailRequest request) {
        if (request.attachments().isEmpty()) return;
        var ids = request.attachments().stream().map(MailAttachment::fileId).collect(Collectors.toSet());
        var found = files.findAll(ids);
        if (found.size() != ids.size()) throw ApiException.badRequest("error.fileNotFound");
        var sizes = found.stream().collect(Collectors.toMap(FileObject::getId, FileObject::getSize));
        var total = request.attachments().stream()
                .mapToLong(a -> sizes.get(a.fileId()))
                .sum();
        var limit = properties.mail().maxAttachmentSize();
        if (total > limit.toBytes())
            throw new ApiException(HttpStatus.CONTENT_TOO_LARGE, "error.mailAttachmentTooLarge", limit.toMegabytes());
    }
}
