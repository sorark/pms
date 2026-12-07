package com.sorark.sample.customer;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.raku.ai.action.AiAction;
import com.sorark.raku.ai.action.AiProposal;
import com.sorark.raku.ai.action.AiProposal.AiChange;
import com.sorark.sample.SamplePermissions;
import com.sorark.sample.customer.CustomerDtos.CustomerRequest;
import jakarta.validation.constraints.NotNull;
import java.util.ArrayList;
import java.util.UUID;
import org.springframework.context.MessageSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.stereotype.Component;

/**
 * AI 对话中修改客户的等级、状态（示例）。AI 只生成提案，用户确认后才通过 CustomerService 更新
 * （与编辑画面相同的校验、乐观锁与修改历史）。信用额度需要承认，不在这里修改。
 */
@Component
public class UpdateCustomerAction implements AiAction<UpdateCustomerAction.Params> {

    private final CustomerService customers;
    private final MessageSource messages;

    public UpdateCustomerAction(CustomerService customers, MessageSource messages) {
        this.customers = customers;
        this.messages = messages;
    }

    public record Params(
            @NotNull @JsonPropertyDescription("id of the customer (from search_customers)")
            UUID id,

            @JsonPropertyDescription("New level: key, normal or potential. Omit to keep")
            String level,

            @JsonPropertyDescription("New status: active or inactive. Omit to keep")
            String status,

            Long version) {}

    @Override
    public String name() {
        return "update_customer";
    }

    @Override
    public String description() {
        return "Change a customer's level and/or status. The credit limit cannot be changed here"
                + " (it needs an approval request on the customer screen).";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return SamplePermissions.CUSTOMER_EDIT;
    }

    @Override
    public AiProposal<Params> propose(Params p) {
        if (p.id() == null) throw new IllegalArgumentException("id is required");
        var c = customers.get(p.id());
        var level = p.level() == null || p.level().isBlank() ? c.level() : parseLevel(p.level());
        var status = p.status() == null || p.status().isBlank() ? c.status() : parseStatus(p.status());
        var changes = new ArrayList<AiChange>();
        if (level != c.level())
            changes.add(new AiChange(
                    msg("customer.csv.level"),
                    msg("customer.level." + c.level().value()),
                    msg("customer.level." + level.value())));
        if (status != c.status())
            changes.add(new AiChange(
                    msg("customer.csv.status"),
                    msg("customer.status." + c.status().value()),
                    msg("customer.status." + status.value())));
        return new AiProposal<>(
                msg("customer.ai.title", c.name()),
                changes,
                new Params(c.id(), level.value(), status.value(), c.version()));
    }

    @Override
    public String execute(Params p) {
        var c = customers.get(p.id());
        var updated = customers.update(
                p.id(),
                new CustomerRequest(
                        c.name(),
                        c.email(),
                        parseLevel(p.level()),
                        parseStatus(p.status()),
                        c.creditLimit(),
                        c.currency(),
                        c.contacts(),
                        p.version()));
        return msg("customer.ai.updated", updated.name());
    }

    private static CustomerLevel parseLevel(String v) {
        try {
            return CustomerLevel.from(v.strip());
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("level must be key, normal or potential");
        }
    }

    private static CustomerStatus parseStatus(String v) {
        try {
            return CustomerStatus.from(v.strip());
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("status must be active or inactive");
        }
    }

    private String msg(String key, Object... args) {
        return messages.getMessage(key, args, key, LocaleContextHolder.getLocale());
    }
}
