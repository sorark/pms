package com.sorark.sample.customer;

import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.Money;
import com.sorark.raku.system.approval.Applicant;
import com.sorark.raku.system.approval.ApprovalContext;
import com.sorark.raku.system.approval.ApprovalHandler;
import com.sorark.raku.system.approval.ApprovalStepDef;
import com.sorark.sample.SamplePermissions;
import com.sorark.sample.customer.CreditLimitDtos.CreditLimitChange;
import com.sorark.sample.customer.CreditLimitDtos.CreditLimitSnapshot;
import java.math.BigDecimal;
import java.util.List;
import java.util.Objects;
import org.springframework.stereotype.Component;

/**
 * 承认机制的示例：信用額度変更申請。有 customer:view 的人申请，
 * 第 1 步「確認」由 customer:edit、第 2 步「承認」由 customer:approve 承认，最终承认后更新客户的信用额度。
 */
@Component
class CreditLimitApproval implements ApprovalHandler<CreditLimitChange> {

    static final String TYPE = "customer.creditLimit";

    private final CustomerRepository customers;
    private final Currencies currencies;

    CreditLimitApproval(CustomerRepository customers, Currencies currencies) {
        this.customers = customers;
        this.currencies = currencies;
    }

    @Override
    public String type() {
        return TYPE;
    }

    @Override
    public Class<CreditLimitChange> payloadType() {
        return CreditLimitChange.class;
    }

    @Override
    public void validate(CreditLimitChange p, Applicant applicant) {
        var customer = find(p);
        Money.requireScale(p.creditLimit(), p.currency());
        if (same(customer.getCreditLimit(), p.creditLimit())
                && customer.getCurrency().equals(p.currency()))
            throw ApiException.badRequest("error.creditLimitUnchanged").withField("creditLimit");
    }

    @Override
    public String summary(CreditLimitChange p, Applicant applicant) {
        return find(p).getName();
    }

    @Override
    public List<ApprovalStepDef> route(CreditLimitChange p, Applicant applicant) {
        return List.of(
                ApprovalStepDef.permission("approval.step.check", SamplePermissions.CUSTOMER_EDIT),
                ApprovalStepDef.permission("approval.step.approve", SamplePermissions.CUSTOMER_APPROVE));
    }

    /** 同一客户同时只能有一个进行中的申请 */
    @Override
    public String subjectKey(CreditLimitChange p, Applicant applicant) {
        return "customer:" + p.customerId();
    }

    @Override
    public Object snapshot(CreditLimitChange p, Applicant applicant) {
        var c = find(p);
        return new CreditLimitSnapshot(
                c.getName(),
                c.getCreditLimit() == null ? null : Money.scaled(c.getCreditLimit(), c.getCurrency()),
                c.getCurrency());
    }

    /** 申请后额度已被他人修改时不更新（承认人差し戻し，申请人按最新的值再申请） */
    @Override
    public void onApproved(CreditLimitChange p, ApprovalContext context) {
        var customer = find(p);
        var before = context.snapshot(CreditLimitSnapshot.class);
        if (!same(before.creditLimit(), customer.getCreditLimit())
                || !before.currency().equals(customer.getCurrency()))
            throw ApiException.conflict("error.approvalTargetChanged");
        customer.changeCreditLimit(p.creditLimit(), currencies.resolve(p.currency()));
    }

    /** 有编辑权限的人可以查看全部信用额度申请 */
    @Override
    public String viewPermission() {
        return SamplePermissions.CUSTOMER_EDIT;
    }

    private Customer find(CreditLimitChange p) {
        return customers
                .findById(p.customerId())
                .orElseThrow(
                        () -> ApiException.notFound("error.customerNotFound").withField("customerId"));
    }

    private static boolean same(BigDecimal a, BigDecimal b) {
        return a == null || b == null ? Objects.equals(a, b) : a.compareTo(b) == 0;
    }
}
