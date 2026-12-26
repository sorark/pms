package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.order.ContractType;
import com.sorark.pms.order.OrderDtos.OrderLineRequest;
import com.sorark.pms.order.OrderDtos.OrderRequest;
import com.sorark.pms.order.OrderService;
import com.sorark.pms.order.OrderStatus;
import com.sorark.pms.order.OrderUnit;
import com.sorark.pms.order.Settlement;
import com.sorark.raku.ai.action.AiAction;
import com.sorark.raku.ai.action.AiProposal;
import com.sorark.raku.ai.action.AiProposal.AiChange;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Component;

/**
 * AI 提案：新建受注（含明细行）。受注番号自动采番、金额由明细计算。AI 只生成提案，用户确认后才通过 OrderService 登记
 * （与新建画面相同的校验）。需要 order:edit。
 */
@Component
public class CreateOrderAction implements AiAction<CreateOrderAction.Params> {

    private final OrderService orders;
    private final ActionSupport support;

    CreateOrderAction(OrderService orders, ActionSupport support) {
        this.orders = orders;
        this.support = support;
    }

    public record Line(
            @JsonPropertyDescription("Item (work) name") String item,

            @JsonPropertyDescription("Employee code of the person doing the work. Omit if not assigned")
            String employeeCode,

            @JsonPropertyDescription("Unit: month, hour or lot")
            String unit,

            @JsonPropertyDescription("Unit price (amount per unit)")
            BigDecimal unitPrice,

            @JsonPropertyDescription("Quantity (number of months / hours / lots)")
            BigDecimal quantity,

            @JsonPropertyDescription("Line start date (yyyy-MM-dd). Omit to use the order period")
            LocalDate startDate,

            @JsonPropertyDescription("Line end date (yyyy-MM-dd). Omit to use the order period")
            LocalDate endDate,

            @JsonPropertyDescription(
                    "Settlement of working hours: none (default) or range. range is only for unit month and needs lowerHours and upperHours")
            String settlement,

            @JsonPropertyDescription("Lower limit of monthly hours (range settlement)")
            BigDecimal lowerHours,

            @JsonPropertyDescription("Upper limit of monthly hours (range settlement)")
            BigDecimal upperHours,

            @JsonPropertyDescription(
                    "Rate (amount per hour) charged for hours above the upper limit (range settlement)")
            BigDecimal excessRate,

            @JsonPropertyDescription(
                    "Rate (amount per hour) deducted for hours below the lower limit (range settlement)")
            BigDecimal deductionRate,

            @JsonPropertyDescription("Note") String note) {}

    public record Params(
            @JsonPropertyDescription(
                    "Project number (P2026-0001) the order belongs to. Every order belongs to a project of the same customer")
            String projectNumber,

            @JsonPropertyDescription("Customer (partner) code")
            String partnerCode,

            @JsonPropertyDescription("Order title") String title,

            @JsonPropertyDescription("quasi_mandate, contract_work, dispatch or other")
            String contractType,

            @JsonPropertyDescription(
                    "prospect (default), lost or cancelled. An order becomes ordered only when it is approved:"
                            + " create it as prospect and the user submits it for approval on the order screen")
            String status,

            @JsonPropertyDescription("Order date (yyyy-MM-dd). Required when the status is ordered or completed")
            LocalDate orderDate,

            @JsonPropertyDescription("Contract start date (yyyy-MM-dd)")
            LocalDate startDate,

            @JsonPropertyDescription("Contract end date (yyyy-MM-dd)")
            LocalDate endDate,

            @JsonPropertyDescription("Department code of the responsible department")
            String deptCode,

            @JsonPropertyDescription("Employee code of the sales person in charge")
            String ownerCode,

            @JsonPropertyDescription("Customer's order number. Omit if none")
            String customerOrderNo,

            @JsonPropertyDescription("Note") String note,

            @JsonPropertyDescription("Order lines (at least one)")
            List<Line> lines) {}

    @Override
    public String name() {
        return "create_order";
    }

    @Override
    public String description() {
        return "Register a new sales order with its lines. The order number is assigned automatically and the amount is"
                + " calculated from the lines (excluding tax). Use search_partners, list_organization and"
                + " search_employees to find the codes first.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.ORDER_EDIT;
    }

    @Override
    public AiProposal<Params> propose(Params p) {
        var r = request(p);
        var changes = new ArrayList<AiChange>();
        changes.add(new AiChange(support.field("project"), null, support.lookup.name("project", r.projectId())));
        changes.add(new AiChange(support.field("customerName"), null, support.lookup.name("partner", r.partnerId())));
        changes.add(new AiChange(support.field("title"), null, r.title()));
        changes.add(new AiChange(
                support.field("contractType"),
                null,
                support.msg("ai.order.contractType." + r.contractType().name().toLowerCase())));
        changes.add(new AiChange(
                support.field("status"),
                null,
                support.msg("ai.order.status." + r.status().name().toLowerCase())));
        if (r.orderDate() != null)
            changes.add(
                    new AiChange(support.field("orderDate"), null, r.orderDate().toString()));
        changes.add(new AiChange(support.field("startDate"), null, r.startDate().toString()));
        changes.add(new AiChange(support.field("endDate"), null, r.endDate().toString()));
        changes.add(new AiChange(support.field("dept"), null, support.lookup.name("dept", r.deptId())));
        changes.add(new AiChange(support.field("salesOwner"), null, support.lookup.name("employee", r.ownerId())));
        if (r.customerOrderNo() != null)
            changes.add(new AiChange(support.field("customerOrderNo"), null, r.customerOrderNo()));
        var currency = support.currencies.defaultCurrency();
        for (int i = 0; i < r.lines().size(); i++) {
            var l = r.lines().get(i);
            var who = l.employeeId() == null ? "" : " / " + support.lookup.name("employee", l.employeeId());
            changes.add(new AiChange(
                    support.msg("ai.field.line", i + 1),
                    null,
                    l.item() + who + ": " + support.money(l.unitPrice(), currency) + " × "
                            + l.quantity().stripTrailingZeros().toPlainString() + " "
                            + support.msg("ai.order.unit." + l.unit().name().toLowerCase())));
        }
        if (r.note() != null) changes.add(new AiChange(support.field("note"), null, r.note()));
        return new AiProposal<>(support.msg("ai.action.order.create.title", r.title()), changes, p);
    }

    @Override
    public String execute(Params p) {
        var created = orders.create(support.validated(request(p)));
        return support.msg("ai.action.order.create.done", created.number());
    }

    /** 参数 → 请求（编码换成 ID，枚举解析）。不合法时抛出英文说明（propose 时转告 AI） */
    private OrderRequest request(Params p) {
        if (ActionSupport.blank(p.projectNumber())) throw new IllegalArgumentException("projectNumber is required");
        if (ActionSupport.blank(p.partnerCode())) throw new IllegalArgumentException("partnerCode is required");
        if (ActionSupport.blank(p.title())) throw new IllegalArgumentException("title is required");
        if (ActionSupport.blank(p.contractType())) throw new IllegalArgumentException("contractType is required");
        if (p.lines() == null || p.lines().isEmpty())
            throw new IllegalArgumentException("At least one line is required");
        var start = ActionSupport.date("startDate", p.startDate());
        var end = ActionSupport.date("endDate", p.endDate());
        if (end.isBefore(start)) throw new IllegalArgumentException("endDate must not be before startDate");
        var status = ActionSupport.blank(p.status())
                ? OrderStatus.PROSPECT
                : ActionSupport.parseEnum(OrderStatus.class, p.status(), "status");
        if (status == OrderStatus.ORDERED || status == OrderStatus.COMPLETED)
            throw new IllegalArgumentException("An order becomes ordered only when it is approved. Create it as"
                    + " prospect; the user then submits it for approval on the order screen");
        var projectId = support.lookup.project(p.projectNumber());
        var partnerId = support.lookup.partner(p.partnerCode());
        var deptId = support.lookup.dept(requireCode("deptCode", p.deptCode()));
        var ownerId = support.lookup.employee(requireCode("ownerCode", p.ownerCode()));
        var lines = new ArrayList<OrderLineRequest>();
        for (var l : p.lines()) {
            if (ActionSupport.blank(l.item())) throw new IllegalArgumentException("Each line needs an item");
            if (ActionSupport.blank(l.unit()))
                throw new IllegalArgumentException("Each line needs a unit (month, hour or lot)");
            if (l.unitPrice() == null || l.quantity() == null)
                throw new IllegalArgumentException("Each line needs unitPrice and quantity");
            lines.add(new OrderLineRequest(
                    null,
                    l.item().strip(),
                    support.lookup.employee(l.employeeCode()),
                    ActionSupport.parseEnum(OrderUnit.class, l.unit(), "unit"),
                    l.unitPrice(),
                    l.quantity(),
                    l.startDate() != null ? l.startDate() : start,
                    l.endDate() != null ? l.endDate() : end,
                    ActionSupport.blank(l.settlement())
                            ? Settlement.NONE
                            : ActionSupport.parseEnum(Settlement.class, l.settlement(), "settlement"),
                    l.lowerHours(),
                    l.upperHours(),
                    l.excessRate(),
                    l.deductionRate(),
                    ActionSupport.blank(l.note()) ? null : l.note().strip()));
        }
        return new OrderRequest(
                projectId,
                partnerId,
                p.title().strip(),
                ActionSupport.parseEnum(ContractType.class, p.contractType(), "contractType"),
                status,
                p.orderDate(),
                start,
                end,
                deptId,
                ownerId,
                ActionSupport.blank(p.customerOrderNo())
                        ? null
                        : p.customerOrderNo().strip(),
                null,
                lines,
                List.of(),
                ActionSupport.blank(p.note()) ? null : p.note().strip(),
                null);
    }

    private static String requireCode(String what, String value) {
        if (ActionSupport.blank(value)) throw new IllegalArgumentException(what + " is required");
        return value;
    }
}
