package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.partner.PartnerDtos.PartnerRequest;
import com.sorark.pms.partner.PartnerService;
import com.sorark.pms.partner.PartnerStatus;
import com.sorark.raku.ai.action.AiAction;
import com.sorark.raku.ai.action.AiProposal;
import com.sorark.raku.ai.action.AiProposal.AiChange;
import jakarta.validation.constraints.NotNull;
import java.util.ArrayList;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * AI 提案：修改取引先的状态、自社担当、締日・支払条件、备注。AI 只生成提案，用户确认后才通过 PartnerService 更新
 * （与编辑画面相同的校验、乐观锁与修改历史）。需要 partner:edit。
 */
@Component
public class UpdatePartnerAction implements AiAction<UpdatePartnerAction.Params> {

    private final PartnerService partners;
    private final ActionSupport support;

    UpdatePartnerAction(PartnerService partners, ActionSupport support) {
        this.partners = partners;
        this.support = support;
    }

    public record Params(
            @NotNull @JsonPropertyDescription("id of the partner (from search_partners)")
            UUID id,

            @JsonPropertyDescription("New status: active or stopped. Omit to keep")
            String status,

            @JsonPropertyDescription("Employee code of the new account manager (our person in charge). Omit to keep")
            String ownerCode,

            @JsonPropertyDescription("Closing day of the month (1-31, 31 = end of month). Omit to keep")
            Integer closingDay,

            @JsonPropertyDescription("Months after the closing month the payment is due (0 = same month). Omit to keep")
            Integer paymentMonth,

            @JsonPropertyDescription("Payment day of the month (1-31, 31 = end of month). Omit to keep")
            Integer paymentDay,

            @JsonPropertyDescription("New note. An empty string clears the note. Omit to keep")
            String note,

            Long version) {}

    @Override
    public String name() {
        return "update_partner";
    }

    @Override
    public String description() {
        return "Change a business partner's status (active/stopped), account manager, closing day, payment month and day,"
                + " or note. Other data (name, address, contacts, bank account) cannot be changed here.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.PARTNER_EDIT;
    }

    @Override
    public AiProposal<Params> propose(Params p) {
        if (p.id() == null) throw new IllegalArgumentException("id is required");
        var c = partners.get(p.id());
        var status = ActionSupport.keepOrParse(
                p.status(), c.status(), v -> ActionSupport.parseEnum(PartnerStatus.class, v, "status"));
        var ownerId = ActionSupport.blank(p.ownerCode()) ? c.ownerId() : support.lookup.employee(p.ownerCode());
        var closingDay = p.closingDay() != null ? p.closingDay() : c.closingDay();
        var paymentMonth = p.paymentMonth() != null ? p.paymentMonth() : c.paymentMonth();
        var paymentDay = p.paymentDay() != null ? p.paymentDay() : c.paymentDay();
        var note = p.note() == null
                ? c.note()
                : (p.note().isBlank() ? null : p.note().strip());

        var changes = new ArrayList<AiChange>();
        if (status != c.status())
            changes.add(new AiChange(
                    support.field("status"),
                    support.msg("ai.partner.status." + c.status().name().toLowerCase()),
                    support.msg("ai.partner.status." + status.name().toLowerCase())));
        if (!Objects.equals(ownerId, c.ownerId()))
            changes.add(new AiChange(
                    support.field("owner"),
                    c.owner() == null ? null : c.owner().name(),
                    support.lookup.name("employee", ownerId)));
        if (!Objects.equals(closingDay, c.closingDay())) changes.add(change("closingDay", c.closingDay(), closingDay));
        if (!Objects.equals(paymentMonth, c.paymentMonth()))
            changes.add(change("paymentMonth", c.paymentMonth(), paymentMonth));
        if (!Objects.equals(paymentDay, c.paymentDay())) changes.add(change("paymentDay", c.paymentDay(), paymentDay));
        if (!Objects.equals(note, c.note())) changes.add(change("note", c.note(), note));

        // 执行时再次按编码解析（参数来自前端）：这里把编码规范化后带到 execute
        var ownerCode = ownerId == null ? null : ownerCodeOf(ownerId);
        return new AiProposal<>(
                support.msg("ai.action.partner.update.title", c.name()),
                changes,
                new Params(
                        c.id(),
                        status.name().toLowerCase(),
                        ownerCode,
                        closingDay,
                        paymentMonth,
                        paymentDay,
                        note == null ? "" : note,
                        c.version()));
    }

    @Override
    public String execute(Params p) {
        if (p.id() == null || p.version() == null) throw new IllegalArgumentException("id and version are required");
        var c = partners.get(p.id());
        var status = ActionSupport.keepOrParse(
                p.status(), c.status(), v -> ActionSupport.parseEnum(PartnerStatus.class, v, "status"));
        var ownerId = ActionSupport.blank(p.ownerCode()) ? null : support.lookup.employee(p.ownerCode());
        var updated = partners.update(
                p.id(),
                support.validated(new PartnerRequest(
                        c.name(),
                        c.nameKana(),
                        c.shortName(),
                        c.nameEn(),
                        c.shortNameEn(),
                        c.customer(),
                        c.supplier(),
                        c.representative(),
                        c.corporateNumber(),
                        c.invoiceNumber(),
                        c.postalCode(),
                        c.address(),
                        c.phone(),
                        c.fax(),
                        c.url(),
                        p.closingDay(),
                        p.paymentMonth(),
                        p.paymentDay(),
                        c.transferFeeBearer(),
                        ownerId,
                        status,
                        ActionSupport.blank(p.note()) ? null : p.note().strip(),
                        p.version())));
        return support.msg("ai.action.partner.update.done", updated.name());
    }

    private AiChange change(String field, Object before, Object after) {
        return new AiChange(support.field(field), before == null ? null : before.toString(), ActionSupport.text(after));
    }

    private String ownerCodeOf(UUID employeeId) {
        return support.lookup.code("employee", employeeId);
    }
}
