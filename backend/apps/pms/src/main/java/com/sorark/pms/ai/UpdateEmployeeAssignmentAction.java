package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.employee.EmployeeDtos.EmployeeRequest;
import com.sorark.pms.employee.EmployeeService;
import com.sorark.raku.ai.action.AiAction;
import com.sorark.raku.ai.action.AiProposal;
import com.sorark.raku.ai.action.AiProposal.AiChange;
import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * AI 提案：变更社员的所属（部署、役职）、退职日、备注。个人信息（姓名、生日、联系方式、口座等）不能在这里修改，也不经过 AI。
 * AI 只生成提案，用户确认后才通过 EmployeeService 更新（与编辑画面相同的校验、乐观锁与修改历史）。需要 employee:edit。
 */
@Component
public class UpdateEmployeeAssignmentAction implements AiAction<UpdateEmployeeAssignmentAction.Params> {

    private final EmployeeService employees;
    private final ActionSupport support;

    UpdateEmployeeAssignmentAction(EmployeeService employees, ActionSupport support) {
        this.employees = employees;
        this.support = support;
    }

    public record Params(
            @NotNull @JsonPropertyDescription("id of the employee (from search_employees)")
            UUID id,

            @JsonPropertyDescription("Department code of the new department. Omit to keep")
            String deptCode,

            @JsonPropertyDescription(
                    "Position code of the new position (job title). An empty string clears the position. Omit to keep")
            String positionCode,

            @JsonPropertyDescription("Retirement date (yyyy-MM-dd). Omit to keep")
            LocalDate retireDate,

            @JsonPropertyDescription("New note. An empty string clears it. Omit to keep")
            String note,

            Long version) {}

    @Override
    public String name() {
        return "update_employee_assignment";
    }

    @Override
    public String description() {
        return "Change an employee's department, position (job title), retirement date or note. Personal data (name,"
                + " birth date, contact details, bank account) cannot be changed here.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.EMPLOYEE_EDIT;
    }

    @Override
    public AiProposal<Params> propose(Params p) {
        if (p.id() == null) throw new IllegalArgumentException("id is required");
        var e = employees.get(p.id());
        var deptId = ActionSupport.blank(p.deptCode()) ? e.deptId() : support.lookup.dept(p.deptCode());
        var positionId = p.positionCode() == null
                ? e.positionId()
                : (p.positionCode().isBlank() ? null : support.lookup.position(p.positionCode()));
        var retireDate = p.retireDate() != null ? p.retireDate() : e.retireDate();
        var note = p.note() == null
                ? e.note()
                : (p.note().isBlank() ? null : p.note().strip());
        if (retireDate != null && retireDate.isBefore(e.hireDate()))
            throw new IllegalArgumentException("retireDate must not be before the hire date " + e.hireDate());

        var changes = new ArrayList<AiChange>();
        if (!Objects.equals(deptId, e.deptId()))
            changes.add(new AiChange(
                    support.field("dept"),
                    support.lookup.name("dept", e.deptId()),
                    ActionSupport.text(support.lookup.name("dept", deptId))));
        if (!Objects.equals(positionId, e.positionId()))
            changes.add(new AiChange(
                    support.field("position"),
                    support.lookup.name("job_position", e.positionId()),
                    ActionSupport.text(support.lookup.name("job_position", positionId))));
        if (!Objects.equals(retireDate, e.retireDate()))
            changes.add(new AiChange(
                    support.field("retireDate"),
                    e.retireDate() == null ? null : e.retireDate().toString(),
                    ActionSupport.text(retireDate)));
        if (!Objects.equals(note, e.note()))
            changes.add(new AiChange(support.field("note"), e.note(), ActionSupport.text(note)));

        return new AiProposal<>(
                support.msg("ai.action.employee.update.title", e.name()),
                changes,
                new Params(
                        e.id(),
                        support.lookup.code("dept", deptId),
                        positionId == null ? "" : support.lookup.code("job_position", positionId),
                        retireDate,
                        note == null ? "" : note,
                        e.version()));
    }

    @Override
    public String execute(Params p) {
        if (p.id() == null || p.version() == null) throw new IllegalArgumentException("id and version are required");
        var e = employees.get(p.id());
        var updated = employees.update(
                p.id(),
                support.validated(new EmployeeRequest(
                        e.code(),
                        e.type(),
                        e.name(),
                        e.nameKana(),
                        e.nameRomaji(),
                        e.gender(),
                        e.birthDate(),
                        ActionSupport.blank(p.deptCode()) ? e.deptId() : support.lookup.dept(p.deptCode()),
                        p.positionCode() == null
                                ? e.positionId()
                                : (p.positionCode().isBlank() ? null : support.lookup.position(p.positionCode())),
                        e.partnerId(),
                        e.hireDate(),
                        p.retireDate(),
                        e.email(),
                        e.phone(),
                        e.postalCode(),
                        e.address(),
                        e.nearestStation(),
                        e.userId(),
                        ActionSupport.blank(p.note()) ? null : p.note().strip(),
                        null,
                        p.version())));
        return support.msg("ai.action.employee.update.done", updated.name());
    }
}
