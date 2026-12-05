package com.sorark.sample.customer;

import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.system.approval.ApprovalDtos.ApprovalResponse;
import com.sorark.raku.system.approval.ApprovalService;
import com.sorark.raku.system.audit.AuditLog;
import com.sorark.sample.customer.CreditLimitDtos.CreditLimitApplyRequest;
import com.sorark.sample.customer.CreditLimitDtos.CreditLimitChange;
import com.sorark.sample.customer.CreditLimitDtos.CreditLimitResubmitRequest;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 承认机制的示例：信用額度変更申請的提交与再申请。承认、差し戻し等由框架的 /api/approvals 提供。
 * 申请表单因种类而异，所以提交接口由业务系统提供（参数有类型，前端类型从 OpenAPI 生成）。
 */
@RestController
@RequestMapping("/api/credit-limit-requests")
@PreAuthorize("hasAuthority('customer:view')")
public class CreditLimitController {

    private final ApprovalService approvals;
    private final Currencies currencies;

    public CreditLimitController(ApprovalService approvals, Currencies currencies) {
        this.approvals = approvals;
        this.currencies = currencies;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @AuditLog(value = "approval.submit", target = "approval")
    public ApprovalResponse apply(@Valid @RequestBody CreditLimitApplyRequest r) {
        return approvals.submit(
                CreditLimitApproval.TYPE,
                new CreditLimitChange(
                        r.customerId(),
                        r.creditLimit(),
                        currencies.resolve(r.currency()),
                        r.reason().trim()));
    }

    /** 差し戻し后修改再申请（对象客户不变） */
    @PutMapping("/{id}")
    @AuditLog(value = "approval.resubmit", target = "approval")
    public ApprovalResponse resubmit(@PathVariable UUID id, @Valid @RequestBody CreditLimitResubmitRequest r) {
        var current = approvals.payload(id, CreditLimitChange.class);
        return approvals.resubmit(
                id,
                r.version(),
                new CreditLimitChange(
                        current.customerId(),
                        r.creditLimit(),
                        currencies.resolve(r.currency()),
                        r.reason().trim()));
    }
}
