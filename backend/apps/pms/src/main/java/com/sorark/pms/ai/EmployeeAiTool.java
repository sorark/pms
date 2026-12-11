package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.pms.employee.EmployeeDtos.EmployeeQuery;
import com.sorark.pms.employee.EmployeeService;
import com.sorark.raku.ai.tool.AiSensitive;
import com.sorark.raku.ai.tool.AiTool;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * AI 对话中查询社員。个人信息不发给 AI：姓名发送代号；性别、出生年月日、年龄、邮箱、电话、住址、最近车站、
 * 登录账号、口座信息等不放进结果（结果 record 里没有这些项目）。
 */
@Component
public class EmployeeAiTool implements AiTool<EmployeeAiTool.Params> {

    private final EmployeeService employees;
    private final AiLookup lookup;

    EmployeeAiTool(EmployeeService employees, AiLookup lookup) {
        this.employees = employees;
        this.lookup = lookup;
    }

    public record Params(
            @JsonPropertyDescription("Part of the employee code, name, kana or romaji")
            String keyword,

            @JsonPropertyDescription("regular, contract, freelance or partner (BP: staff of a partner company)")
            String type,

            @JsonPropertyDescription("Department code") String deptCode,

            @JsonPropertyDescription("active or retired") String status,

            @JsonPropertyDescription("Partner (company) code: employees of that partner company (type partner)")
            String partnerCode,

            @JsonPropertyDescription("code.asc (default), hireDate.asc, hireDate.desc, retireDate.desc")
            String sort) {}

    public record Row(
            UUID id,
            String link,
            String code,
            @AiSensitive(AiSensitive.Kind.NAME) String name,
            String type,
            UUID deptId,
            UUID positionId,
            String partnerCode,
            String partnerName,
            LocalDate hireDate,
            LocalDate retireDate,
            String status) {}

    public record Result(long total, List<Row> rows) {}

    @Override
    public String name() {
        return "search_employees";
    }

    @Override
    public String description() {
        return "Search employees (regular, contract, freelance, and BP staff of partner companies). Returns at most "
                + AiLookup.MAX_ROWS + " rows and the total count. deptId and positionId can be matched with the"
                + " list_organization tool. Personal data such as age, birth date, contact details and bank accounts"
                + " is not available.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public String permission() {
        return PmsPermissions.EMPLOYEE_VIEW;
    }

    @Override
    public Object call(Params p) {
        var sort = AiLookup.blank(p.sort()) == null ? "code.asc" : p.sort().strip();
        var page = employees.list(new EmployeeQuery(
                1,
                AiLookup.MAX_ROWS,
                AiLookup.blank(p.keyword()),
                AiLookup.blank(p.type()),
                lookup.dept(p.deptCode()),
                null,
                AiLookup.blank(p.status()),
                lookup.partner(p.partnerCode()),
                null,
                sort));
        var rows = page.list().stream()
                .map(e -> new Row(
                        e.id(),
                        "/employees/" + e.id(),
                        e.code(),
                        e.name(),
                        e.type().name().toLowerCase(),
                        e.deptId(),
                        e.positionId(),
                        e.partnerCode(),
                        e.partnerName(),
                        e.hireDate(),
                        e.retireDate(),
                        e.status().name().toLowerCase()))
                .toList();
        return new Result(page.total(), rows);
    }
}
