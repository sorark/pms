package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.partner.PartnerDtos.PartnerQuery;
import com.sorark.pms.partner.PartnerService;
import com.sorark.raku.ai.tool.AiSensitive;
import com.sorark.raku.ai.tool.AiTool;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * AI 对话中查询取引先（顾客・协力会社）。只返回回答问题需要的项目：地址、电话、联系人等不发送；
 * 自社担当是社员的姓名，发送代号。
 */
@Component
public class PartnerAiTool implements AiTool<PartnerAiTool.Params> {

    private final PartnerService partners;
    private final AiLookup lookup;

    PartnerAiTool(PartnerService partners, AiLookup lookup) {
        this.partners = partners;
        this.lookup = lookup;
    }

    public record Params(
            @JsonPropertyDescription(
                    "Part of the partner code, name, kana, short name, English name or corporate number")
            String keyword,

            @JsonPropertyDescription("customer or supplier") String type,

            @JsonPropertyDescription("active or stopped") String status,

            @JsonPropertyDescription("Employee code of the account manager (our person in charge)")
            String ownerCode,

            @JsonPropertyDescription("code.asc (default), name.asc, createdAt.desc, updatedAt.desc")
            String sort) {}

    public record Row(
            UUID id,
            String link,
            String code,
            String name,
            boolean customer,
            boolean supplier,
            String status,
            Integer closingDay,
            Integer paymentMonth,
            Integer paymentDay,
            String ownerCode,
            @AiSensitive(AiSensitive.Kind.NAME) String ownerName) {}

    public record Result(long total, List<Row> rows) {}

    @Override
    public String name() {
        return "search_partners";
    }

    @Override
    public String description() {
        return "Search business partners (customers and supplier companies). Returns at most " + AiLookup.MAX_ROWS
                + " rows and the total count. closingDay 31 means end of month; paymentMonth is months after the"
                + " closing month (0 = same month) and paymentDay is the payment day of the month (31 = end of month).";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.PARTNER_VIEW;
    }

    @Override
    public Object call(Params p) {
        var sort = AiLookup.blank(p.sort()) == null ? "code.asc" : p.sort().strip();
        var page = partners.list(new PartnerQuery(
                1,
                AiLookup.MAX_ROWS,
                AiLookup.blank(p.keyword()),
                AiLookup.blank(p.type()),
                AiLookup.blank(p.status()),
                lookup.employee(p.ownerCode()),
                null,
                sort));
        var rows = page.list().stream()
                .map(r -> new Row(
                        r.id(),
                        "/partners/" + r.id(),
                        r.code(),
                        r.name(),
                        r.customer(),
                        r.supplier(),
                        r.status().name().toLowerCase(),
                        r.closingDay(),
                        r.paymentMonth(),
                        r.paymentDay(),
                        r.owner() == null ? null : r.owner().code(),
                        r.owner() == null ? null : r.owner().name()))
                .toList();
        return new Result(page.total(), rows);
    }
}
