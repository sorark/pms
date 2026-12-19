package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseQuery;
import com.sorark.pms.purchase.PurchaseDtos.PurchaseResponse;
import com.sorark.pms.purchase.PurchaseService;
import com.sorark.raku.ai.tool.AiSensitive;
import com.sorark.raku.ai.tool.AiTool;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * AI 对话中查询発注（对仕入先・个人事业主的发注）。担当者・明细行的要员是社员，姓名发送代号；备注、附件不发送。
 * {@code number} 指定时返回该発注的明细行（含对应受注明细的单价与粗利）。
 */
@Component
public class PurchaseAiTool implements AiTool<PurchaseAiTool.Params> {

    private final PurchaseService purchases;
    private final AiLookup lookup;

    PurchaseAiTool(PurchaseService purchases, AiLookup lookup) {
        this.purchases = purchases;
        this.lookup = lookup;
    }

    public record Params(
            @JsonPropertyDescription(
                    "Purchase order number (e.g. H2026-0001). When given, returns that purchase order with its lines")
            String number,

            @JsonPropertyDescription(
                    "Part of the purchase order number, title, related sales order number or supplier name")
            String keyword,

            @JsonPropertyDescription("Supplier (partner) code")
            String partnerCode,

            @JsonPropertyDescription("Related sales order number (e.g. J2026-0001)")
            String salesOrderNumber,

            @JsonPropertyDescription("draft, ordered, completed or cancelled")
            String status,

            @JsonPropertyDescription("quasi_mandate, contract_work, dispatch or other")
            String contractType,

            @JsonPropertyDescription("Department code of the responsible department")
            String deptCode,

            @JsonPropertyDescription("Employee code of the person in charge")
            String ownerCode,

            @JsonPropertyDescription("Only purchase orders whose period ends on or after this date (yyyy-MM-dd)")
            LocalDate from,

            @JsonPropertyDescription("Only purchase orders whose period starts on or before this date (yyyy-MM-dd)")
            LocalDate to,

            @JsonPropertyDescription("number.desc (default), startDate.asc, endDate.asc, amount.desc, updatedAt.desc")
            String sort) {}

    public record Row(
            UUID id,
            String link,
            String number,
            String title,
            String partnerCode,
            String partnerName,
            String salesOrderNumber,
            String contractType,
            String status,
            LocalDate orderDate,
            LocalDate startDate,
            LocalDate endDate,
            String deptCode,
            String deptName,
            String ownerCode,
            @AiSensitive(AiSensitive.Kind.NAME) String ownerName,
            String currency,
            BigDecimal amount) {}

    public record Line(
            String item,
            String employeeCode,
            @AiSensitive(AiSensitive.Kind.NAME) String employeeName,
            String unit,
            BigDecimal unitPrice,
            BigDecimal quantity,
            BigDecimal amount,
            LocalDate startDate,
            LocalDate endDate,
            String settlement,
            BigDecimal salesUnitPrice,
            BigDecimal margin,
            BigDecimal marginRate) {}

    public record Result(long total, List<Row> rows, List<Line> lines) {}

    @Override
    public String name() {
        return "search_purchase_orders";
    }

    @Override
    public String description() {
        return "Search purchase orders (発注: orders we place with suppliers and freelancers). Returns at most "
                + AiLookup.MAX_ROWS
                + " rows, newest first, and the total count. amount is the purchase amount excluding tax, in currency."
                + " Pass number to also get the lines; margin = related sales unit price - purchase unit price,"
                + " marginRate is a percentage.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.PURCHASE_VIEW;
    }

    @Override
    public Object call(Params p) {
        var number = AiLookup.blank(p.number());
        if (number != null) {
            var order = purchases.get(lookup.purchaseOrder(number));
            return new Result(1, List.of(row(order)), lines(order));
        }
        var sort = AiLookup.blank(p.sort()) == null ? "number.desc" : p.sort().strip();
        var page = purchases.list(new PurchaseQuery(
                1,
                AiLookup.MAX_ROWS,
                AiLookup.blank(p.keyword()),
                lookup.partner(p.partnerCode()),
                lookup.order(p.salesOrderNumber()),
                null,
                AiLookup.blank(p.status()),
                AiLookup.blank(p.contractType()),
                lookup.dept(p.deptCode()),
                lookup.employee(p.ownerCode()),
                p.from(),
                p.to(),
                null,
                sort));
        return new Result(
                page.total(), page.list().stream().map(PurchaseAiTool::row).toList(), List.of());
    }

    private static Row row(PurchaseResponse o) {
        return new Row(
                o.id(),
                "/purchase-orders/" + o.id(),
                o.number(),
                o.title(),
                o.partner() == null ? null : o.partner().code(),
                o.partner() == null ? null : o.partner().name(),
                o.salesOrder() == null ? null : o.salesOrder().code(),
                o.contractType().name().toLowerCase(),
                o.status().name().toLowerCase(),
                o.orderDate(),
                o.startDate(),
                o.endDate(),
                o.dept() == null ? null : o.dept().code(),
                o.dept() == null ? null : o.dept().name(),
                o.owner() == null ? null : o.owner().code(),
                o.owner() == null ? null : o.owner().name(),
                o.currency().getCurrencyCode(),
                o.amount());
    }

    private static List<Line> lines(PurchaseResponse o) {
        return o.lines().stream()
                .map(l -> new Line(
                        l.item(),
                        l.employee() == null ? null : l.employee().code(),
                        l.employee() == null ? null : l.employee().name(),
                        l.unit().name().toLowerCase(),
                        l.unitPrice(),
                        l.quantity(),
                        l.amount(),
                        l.startDate(),
                        l.endDate(),
                        l.settlement() == null ? null : l.settlement().name().toLowerCase(),
                        l.salesLine() == null ? null : l.salesLine().unitPrice(),
                        l.margin(),
                        l.marginRate()))
                .toList();
    }
}
