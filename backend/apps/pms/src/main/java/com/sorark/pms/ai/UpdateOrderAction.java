package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.order.OrderDtos.OrderLineRequest;
import com.sorark.pms.order.OrderDtos.OrderRequest;
import com.sorark.pms.order.OrderService;
import com.sorark.pms.order.OrderStatus;
import com.sorark.raku.ai.action.AiAction;
import com.sorark.raku.ai.action.AiProposal;
import com.sorark.raku.ai.action.AiProposal.AiChange;
import com.sorark.raku.system.approval.ApprovalStatus;
import com.sorark.raku.system.file.FileDtos.FileResponse;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * AI 提案：修改受注的状态、受注日、期间、担当部署・营业担当、件名、先方注文番号、备注（明细行与附件不变）。
 * AI 只生成提案，用户确认后才通过 OrderService 更新（与编辑画面相同的校验、乐观锁与修改历史）。需要 order:edit。
 */
@Component
public class UpdateOrderAction implements AiAction<UpdateOrderAction.Params> {

    private final OrderService orders;
    private final ActionSupport support;

    UpdateOrderAction(OrderService orders, ActionSupport support) {
        this.orders = orders;
        this.support = support;
    }

    public record Params(
            @NotNull @JsonPropertyDescription("id of the order (from search_orders)")
            UUID id,

            @JsonPropertyDescription("New status: prospect, ordered, completed, lost or cancelled. Omit to keep")
            String status,

            @JsonPropertyDescription(
                    "Order date (yyyy-MM-dd). Required when the status is ordered or completed. Omit to keep")
            LocalDate orderDate,

            @JsonPropertyDescription("Contract start date (yyyy-MM-dd). Omit to keep")
            LocalDate startDate,

            @JsonPropertyDescription("Contract end date (yyyy-MM-dd). Omit to keep")
            LocalDate endDate,

            @JsonPropertyDescription("Department code of the responsible department. Omit to keep")
            String deptCode,

            @JsonPropertyDescription("Employee code of the sales person in charge. Omit to keep")
            String ownerCode,

            @JsonPropertyDescription("New title. Omit to keep")
            String title,

            @JsonPropertyDescription("Customer's order number. An empty string clears it. Omit to keep")
            String customerOrderNo,

            @JsonPropertyDescription("New note. An empty string clears it. Omit to keep")
            String note,

            Long version) {}

    @Override
    public String name() {
        return "update_order";
    }

    @Override
    public String description() {
        return "Change a sales order's status, order date, contract period, department, sales person, title, the"
                + " customer's order number or note. The order lines and the customer cannot be changed here."
                + " A prospect order becomes ordered only through approval (the user submits it on the order screen);"
                + " changing the contract period of an ordered order returns it to prospect for re-approval.";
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
        if (p.id() == null) throw new IllegalArgumentException("id is required");
        var o = orders.get(p.id());
        var status = ActionSupport.keepOrParse(
                p.status(), o.status(), v -> ActionSupport.parseEnum(OrderStatus.class, v, "status"));
        var orderDate = p.orderDate() != null ? p.orderDate() : o.orderDate();
        var startDate = p.startDate() != null ? p.startDate() : o.startDate();
        var endDate = p.endDate() != null ? p.endDate() : o.endDate();
        var deptId = ActionSupport.blank(p.deptCode()) ? o.deptId() : support.lookup.dept(p.deptCode());
        var ownerId = ActionSupport.blank(p.ownerCode()) ? o.ownerId() : support.lookup.employee(p.ownerCode());
        var title = ActionSupport.blank(p.title()) ? o.title() : p.title().strip();
        var customerOrderNo = p.customerOrderNo() == null ? o.customerOrderNo() : blankToNull(p.customerOrderNo());
        var note = p.note() == null ? o.note() : blankToNull(p.note());
        var ordered = status == OrderStatus.ORDERED || status == OrderStatus.COMPLETED;
        if (ordered && o.status() != OrderStatus.ORDERED && o.status() != OrderStatus.COMPLETED)
            throw new IllegalArgumentException("A prospect, lost or cancelled order becomes ordered only when it is"
                    + " approved; the user submits it for approval on the order screen");
        if (o.approval() != null && o.approval().status() == ApprovalStatus.PENDING)
            throw new IllegalArgumentException("This order is awaiting approval and cannot be changed");
        if (ordered && orderDate == null)
            throw new IllegalArgumentException("orderDate is required when the status is ordered or completed");
        if (endDate.isBefore(startDate)) throw new IllegalArgumentException("endDate must not be before startDate");

        var changes = new ArrayList<AiChange>();
        if (status != o.status())
            changes.add(new AiChange(
                    support.field("status"),
                    support.msg("ai.order.status." + o.status().name().toLowerCase()),
                    support.msg("ai.order.status." + status.name().toLowerCase())));
        diff(changes, "orderDate", o.orderDate(), orderDate);
        diff(changes, "startDate", o.startDate(), startDate);
        diff(changes, "endDate", o.endDate(), endDate);
        if (!Objects.equals(deptId, o.deptId()))
            changes.add(new AiChange(
                    support.field("dept"),
                    o.dept() == null ? null : o.dept().name(),
                    support.lookup.name("dept", deptId)));
        if (!Objects.equals(ownerId, o.ownerId()))
            changes.add(new AiChange(
                    support.field("salesOwner"),
                    o.owner() == null ? null : o.owner().name(),
                    support.lookup.name("employee", ownerId)));
        diff(changes, "title", o.title(), title);
        diff(changes, "customerOrderNo", o.customerOrderNo(), customerOrderNo);
        diff(changes, "note", o.note(), note);

        return new AiProposal<>(
                support.msg("ai.action.order.update.title", o.number(), o.title()),
                changes,
                new Params(
                        o.id(),
                        status.name().toLowerCase(),
                        orderDate,
                        startDate,
                        endDate,
                        support.lookup.code("dept", deptId),
                        support.lookup.code("employee", ownerId),
                        title,
                        customerOrderNo == null ? "" : customerOrderNo,
                        note == null ? "" : note,
                        o.version()));
    }

    @Override
    public String execute(Params p) {
        if (p.id() == null || p.version() == null) throw new IllegalArgumentException("id and version are required");
        var o = orders.get(p.id());
        var lines = o.lines().stream()
                .map(l -> new OrderLineRequest(
                        l.id(),
                        l.item(),
                        l.employeeId(),
                        l.unit(),
                        l.unitPrice(),
                        l.quantity(),
                        l.startDate(),
                        l.endDate(),
                        l.settlement(),
                        l.lowerHours(),
                        l.upperHours(),
                        l.excessRate(),
                        l.deductionRate(),
                        l.note()))
                .toList();
        var updated = orders.update(
                p.id(),
                support.validated(new OrderRequest(
                        o.projectId(),
                        o.partnerId(),
                        ActionSupport.blank(p.title()) ? o.title() : p.title().strip(),
                        o.contractType(),
                        ActionSupport.keepOrParse(
                                p.status(), o.status(), v -> ActionSupport.parseEnum(OrderStatus.class, v, "status")),
                        p.orderDate(),
                        p.startDate() != null ? p.startDate() : o.startDate(),
                        p.endDate() != null ? p.endDate() : o.endDate(),
                        ActionSupport.blank(p.deptCode()) ? o.deptId() : support.lookup.dept(p.deptCode()),
                        ActionSupport.blank(p.ownerCode()) ? o.ownerId() : support.lookup.employee(p.ownerCode()),
                        blankToNull(p.customerOrderNo()),
                        o.currency(),
                        lines,
                        o.files().stream().map(FileResponse::id).toList(),
                        blankToNull(p.note()),
                        p.version())));
        return support.msg("ai.action.order.update.done", updated.number());
    }

    private void diff(ArrayList<AiChange> changes, String field, Object before, Object after) {
        if (Objects.equals(before, after)) return;
        changes.add(new AiChange(
                support.field(field), before == null ? null : before.toString(), ActionSupport.text(after)));
    }

    private static String blankToNull(String s) {
        return ActionSupport.blank(s) ? null : s.strip();
    }
}
