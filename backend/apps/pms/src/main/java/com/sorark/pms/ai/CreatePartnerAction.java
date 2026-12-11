package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.partner.PartnerDtos.PartnerRequest;
import com.sorark.pms.partner.PartnerService;
import com.sorark.pms.partner.PartnerStatus;
import com.sorark.raku.ai.action.AiAction;
import com.sorark.raku.ai.action.AiProposal;
import com.sorark.raku.ai.action.AiProposal.AiChange;
import jakarta.validation.constraints.NotBlank;
import java.util.ArrayList;
import org.springframework.stereotype.Component;

/**
 * AI 提案：新建取引先。编码由系统自动采番。AI 只生成提案，用户确认后才通过 PartnerService 登记
 * （与新建画面相同的校验与修改历史）。需要 partner:edit。
 */
@Component
public class CreatePartnerAction implements AiAction<CreatePartnerAction.Params> {

    private final PartnerService partners;
    private final ActionSupport support;

    CreatePartnerAction(PartnerService partners, ActionSupport support) {
        this.partners = partners;
        this.support = support;
    }

    public record Params(
            @NotBlank @JsonPropertyDescription("Company name, e.g. 株式会社サンプル")
            String name,

            @NotBlank @JsonPropertyDescription("Company name in katakana (full-width), e.g. カブシキガイシャサンプル")
            String nameKana,

            @JsonPropertyDescription("Short name. Omit if unknown")
            String shortName,

            @JsonPropertyDescription("true if the company is a customer (default true)")
            Boolean customer,

            @JsonPropertyDescription("true if the company is a supplier / partner company (default false)")
            Boolean supplier,

            @JsonPropertyDescription("Representative's name. Omit if unknown")
            String representative,

            @JsonPropertyDescription("Address. Omit if unknown")
            String address,

            @JsonPropertyDescription("Phone number. Omit if unknown")
            String phone,

            @JsonPropertyDescription(
                    "Closing day of the month (1-31, 31 = end of month). Give closingDay, paymentMonth and paymentDay together or not at all")
            Integer closingDay,

            @JsonPropertyDescription("Months after the closing month the payment is due (0 = same month)")
            Integer paymentMonth,

            @JsonPropertyDescription("Payment day of the month (1-31, 31 = end of month)")
            Integer paymentDay,

            @JsonPropertyDescription("Employee code of our person in charge. Omit if unknown")
            String ownerCode,

            @JsonPropertyDescription("Note") String note) {}

    @Override
    public String name() {
        return "create_partner";
    }

    @Override
    public String description() {
        return "Register a new business partner (customer and/or supplier company). The partner code is assigned"
                + " automatically. Bank accounts and contacts cannot be registered here.";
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
        if (ActionSupport.blank(p.name())) throw new IllegalArgumentException("name is required");
        if (ActionSupport.blank(p.nameKana())) throw new IllegalArgumentException("nameKana is required (katakana)");
        boolean customer = p.customer() == null || p.customer();
        boolean supplier = Boolean.TRUE.equals(p.supplier());
        if (!customer && !supplier) throw new IllegalArgumentException("The partner must be a customer or a supplier");
        // 编码不存在时在这里提示（而不是确认后才出错）
        var ownerId = support.lookup.employee(p.ownerCode());

        var changes = new ArrayList<AiChange>();
        add(changes, "name", p.name());
        add(changes, "nameKana", p.nameKana());
        add(changes, "shortName", p.shortName());
        changes.add(new AiChange(support.field("customer"), null, support.yesNo(customer)));
        changes.add(new AiChange(support.field("supplier"), null, support.yesNo(supplier)));
        add(changes, "representative", p.representative());
        add(changes, "address", p.address());
        add(changes, "phone", p.phone());
        if (p.closingDay() != null) add(changes, "closingDay", p.closingDay());
        if (p.paymentMonth() != null) add(changes, "paymentMonth", p.paymentMonth());
        if (p.paymentDay() != null) add(changes, "paymentDay", p.paymentDay());
        if (ownerId != null) add(changes, "owner", support.lookup.name("employee", ownerId));
        add(changes, "note", p.note());
        return new AiProposal<>(
                support.msg("ai.action.partner.create.title", p.name().strip()), changes, p);
    }

    @Override
    public String execute(Params p) {
        if (ActionSupport.blank(p.name()) || ActionSupport.blank(p.nameKana()))
            throw new IllegalArgumentException("name and nameKana are required");
        var created = partners.create(support.validated(new PartnerRequest(
                p.name().strip(),
                p.nameKana().strip(),
                blankToNull(p.shortName()),
                null,
                null,
                p.customer() == null || p.customer(),
                Boolean.TRUE.equals(p.supplier()),
                blankToNull(p.representative()),
                null,
                null,
                null,
                blankToNull(p.address()),
                blankToNull(p.phone()),
                null,
                null,
                p.closingDay(),
                p.paymentMonth(),
                p.paymentDay(),
                null,
                support.lookup.employee(p.ownerCode()),
                PartnerStatus.ACTIVE,
                blankToNull(p.note()),
                null)));
        return support.msg("ai.action.partner.create.done", created.name(), created.code());
    }

    private void add(ArrayList<AiChange> changes, String field, Object value) {
        if (value == null || value.toString().isBlank()) return;
        changes.add(new AiChange(support.field(field), null, value.toString().strip()));
    }

    private static String blankToNull(String s) {
        return ActionSupport.blank(s) ? null : s.strip();
    }
}
