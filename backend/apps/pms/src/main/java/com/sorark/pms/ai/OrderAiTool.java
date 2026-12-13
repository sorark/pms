package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.order.OrderDtos.OrderQuery;
import com.sorark.pms.order.OrderService;
import com.sorark.raku.ai.tool.AiSensitive;
import com.sorark.raku.ai.tool.AiTool;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * AI 对话中查询受注（契约）。营业担当是社员，姓名发送代号；备注、附件不发送。
 * {@code number} 指定时返回该受注的明细行（明细行中的社员姓名也是代号）。
 */
@Component
public class OrderAiTool implements AiTool<OrderAiTool.Params> {

    private final OrderService orders;
    private final AiLookup lookup;

    OrderAiTool(OrderService orders, AiLookup lookup) {
        this.orders = orders;
        this.lookup = lookup;
    }

    public record Params(
            @JsonPropertyDescription("Order number (e.g. J2026-0001). When given, returns that order with its lines")
            String number,

            @JsonPropertyDescription("Part of the order number, title or the customer's order number")
            String keyword,

            @JsonPropertyDescription("Customer (partner) code")
            String partnerCode,

            @JsonPropertyDescription("prospect, ordered, completed, lost or cancelled")
            String status,

            @JsonPropertyDescription("quasi_mandate, contract_work, dispatch or other")
            String contractType,

            @JsonPropertyDescription("Department code of the responsible department")
            String deptCode,

            @JsonPropertyDescription("Employee code of the sales person in charge")
            String ownerCode,

            @JsonPropertyDescription("Only orders whose contract period ends on or after this date (yyyy-MM-dd)")
            LocalDate from,

            @JsonPropertyDescription("Only orders whose contract period starts on or before this date (yyyy-MM-dd)")
            LocalDate to,

            @JsonPropertyDescription("number.desc (default), startDate.asc, endDate.asc, amount.desc, updatedAt.desc")
            String sort) {}

    public record Row(
            UUID id,
            String link,
            String number,
            String title,
            String projectNumber,
            String partnerCode,
            String partnerName,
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
            BigDecimal lowerHours,
            BigDecimal upperHours) {}

    public record Result(long total, List<Row> rows, List<Line> lines) {}

    @Override
    public String name() {
        return "search_orders";
    }

    @Override
    public String description() {
        return "Search sales orders (contracts with customers). Returns at most " + AiLookup.MAX_ROWS
                + " rows, newest first, and the total count. amount is the order amount excluding tax, in currency."
                + " Pass number to also get the order lines (items, staff, unit price, quantity, settlement).";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.ORDER_VIEW;
    }

    @Override
    public Object call(Params p) {
        var number = AiLookup.blank(p.number());
        if (number != null) {
            var order = orders.get(lookup.order(number));
            return new Result(1, List.of(row(order)), lines(order));
        }
        var sort = AiLookup.blank(p.sort()) == null ? "number.desc" : p.sort().strip();
        var page = orders.list(new OrderQuery(
                1,
                AiLookup.MAX_ROWS,
                AiLookup.blank(p.keyword()),
                null,
                lookup.partner(p.partnerCode()),
                AiLookup.blank(p.status()),
                AiLookup.blank(p.contractType()),
                lookup.dept(p.deptCode()),
                lookup.employee(p.ownerCode()),
                p.from(),
                p.to(),
                null,
                sort));
        return new Result(
                page.total(), page.list().stream().map(OrderAiTool::row).toList(), List.of());
    }

    private static Row row(com.sorark.pms.order.OrderDtos.OrderResponse o) {
        return new Row(
                o.id(),
                "/orders/" + o.id(),
                o.number(),
                o.title(),
                o.project() == null ? null : o.project().code(),
                o.partner() == null ? null : o.partner().code(),
                o.partner() == null ? null : o.partner().name(),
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

    private static List<Line> lines(com.sorark.pms.order.OrderDtos.OrderResponse o) {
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
                        l.lowerHours(),
                        l.upperHours()))
                .toList();
    }
}
