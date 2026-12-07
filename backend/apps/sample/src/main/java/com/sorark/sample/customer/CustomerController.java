package com.sorark.sample.customer;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.file.FileService;
import com.sorark.raku.system.job.JobDtos.JobResponse;
import com.sorark.raku.system.job.JobService;
import com.sorark.raku.system.mail.MailRequest;
import com.sorark.raku.system.mail.MailService;
import com.sorark.raku.system.notification.Notification;
import com.sorark.raku.system.notification.NotificationService;
import com.sorark.raku.system.user.UserNames;
import com.sorark.sample.customer.CustomerDtos.CustomerExportRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerImportRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerMailRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerQuery;
import com.sorark.sample.customer.CustomerDtos.CustomerRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerResponse;
import com.sorark.sample.customer.CustomerDtos.CustomerShareRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerShareResponse;
import jakarta.validation.Valid;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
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
@RequestMapping("/api/customers")
public class CustomerController {

    private final CustomerService service;
    private final JobService jobs;
    private final MailService mail;
    private final NotificationService notifications;
    private final UserNames userNames;
    private final FileService files;

    public CustomerController(
            CustomerService service,
            JobService jobs,
            MailService mail,
            NotificationService notifications,
            UserNames userNames,
            FileService files) {
        this.service = service;
        this.jobs = jobs;
        this.mail = mail;
        this.notifications = notifications;
        this.userNames = userNames;
        this.files = files;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('customer:view')")
    public PageResult<CustomerResponse> list(@ParameterObject CustomerQuery query) {
        return service.list(query);
    }

    /** 导出（CSV）：按列表的筛选条件在后台生成文件，完成后在任务中心下载 */
    @PostMapping("/export")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @PreAuthorize("hasAuthority('customer:view')")
    @AuditLog(value = "customer.export", target = "job")
    public JobResponse export(@RequestBody CustomerExportRequest request) {
        return jobs.submit(CustomerExportJob.TYPE, request);
    }

    /** 导入（CSV）：在后台逐行登录，结果与错误明细在任务中心查看 */
    @PostMapping("/import")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @PreAuthorize("hasAuthority('customer:edit')")
    @AuditLog(value = "customer.import", target = "job")
    public JobResponse importCsv(@Valid @RequestBody CustomerImportRequest request) {
        return jobs.submit(CustomerImportJob.TYPE, request);
    }

    /** 给客户发送邮件：在后台发送，失败时自动重试，结果在任务中心查看 */
    @PostMapping("/{id}/mail")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @PreAuthorize("hasAuthority('customer:edit')")
    @AuditLog(value = "customer.mail", target = "customer")
    public JobResponse sendMail(
            @PathVariable UUID id, @Valid @RequestBody CustomerMailRequest request, Authentication auth) {
        var customer = service.get(id);
        var message = MailRequest.of(customer.email(), request.subject(), request.text());
        // 附件只能用本人可以读取的文件（框架的 MailService 不检查访问规则）
        var ids = request.attachments();
        if (files.list(ids, auth).size() != ids.size())
            throw ApiException.badRequest("error.fileNotFound").withField("attachmentIds");
        for (var fileId : ids) message = message.attach(fileId);
        return mail.send(message);
    }

    /**
     * 系统内通知示例：把客户分享给其他用户。对方的顶栏铃铛显示「〇〇 分享了客户「△△」」，点击打开客户一览；
     * 文案 notification.customer.shared 在 messages*.properties 中按三种语言定义
     */
    @PostMapping("/{id}/share")
    @PreAuthorize("hasAuthority('customer:edit')")
    @AuditLog(value = "customer.share", target = "customer")
    public CustomerShareResponse share(
            @PathVariable UUID id, @Valid @RequestBody CustomerShareRequest request, Authentication auth) {
        var customer = service.get(id);
        var me = UUID.fromString(auth.getName());
        var actor = userNames.ofIds(List.of(me)).name(me);
        var notification = Notification.of("customer.shared", actor, customer.name())
                .link("/customers?keyword=" + URLEncoder.encode(customer.email(), StandardCharsets.UTF_8));
        return new CustomerShareResponse(notifications.notify(
                request.userIds(), Boolean.TRUE.equals(request.mail()) ? notification.withMail() : notification));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('customer:view')")
    public CustomerResponse get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('customer:edit')")
    @AuditLog(value = "customer.create", target = "customer")
    public CustomerResponse create(@Valid @RequestBody CustomerRequest request) {
        return service.create(request);
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('customer:edit')")
    @AuditLog(value = "customer.update", target = "customer")
    public CustomerResponse update(@PathVariable UUID id, @Valid @RequestBody CustomerRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAuthority('customer:edit')")
    @AuditLog(value = "customer.delete", target = "customer")
    public void delete(@PathVariable UUID id, @RequestParam long version) {
        service.delete(id, version);
    }
}
