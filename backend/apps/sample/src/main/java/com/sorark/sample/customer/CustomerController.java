package com.sorark.sample.customer;

import com.sorark.raku.core.api.PageResult;
import com.sorark.raku.system.audit.AuditLog;
import com.sorark.raku.system.job.JobDtos.JobResponse;
import com.sorark.raku.system.job.JobService;
import com.sorark.raku.system.mail.MailRequest;
import com.sorark.raku.system.mail.MailService;
import com.sorark.sample.customer.CustomerDtos.CustomerExportRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerImportRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerMailRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerQuery;
import com.sorark.sample.customer.CustomerDtos.CustomerRequest;
import com.sorark.sample.customer.CustomerDtos.CustomerResponse;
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

@RestController
@RequestMapping("/api/customers")
public class CustomerController {

    private final CustomerService service;
    private final JobService jobs;
    private final MailService mail;

    public CustomerController(CustomerService service, JobService jobs, MailService mail) {
        this.service = service;
        this.jobs = jobs;
        this.mail = mail;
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
    public JobResponse sendMail(@PathVariable UUID id, @Valid @RequestBody CustomerMailRequest request) {
        var customer = service.get(id);
        return mail.send(MailRequest.of(customer.email(), request.subject(), request.text()));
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
