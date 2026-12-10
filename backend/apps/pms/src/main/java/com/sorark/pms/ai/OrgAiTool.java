package com.sorark.pms.ai;

import com.sorark.pms.dept.DeptService;
import com.sorark.pms.position.PositionService;
import com.sorark.raku.ai.tool.AiTool;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** AI 对话中查询组织：部署（树）和役職。没有个人信息，登录用户都能查询（与画面一致）。 */
@Component
public class OrgAiTool implements AiTool<OrgAiTool.Params> {

    private final DeptService depts;
    private final PositionService positions;

    OrgAiTool(DeptService depts, PositionService positions) {
        this.depts = depts;
        this.positions = positions;
    }

    /** 没有参数 */
    public record Params() {}

    public record Dept(UUID id, String code, String name, String parentCode) {}

    public record Position(String code, String name) {}

    public record Result(List<Dept> departments, List<Position> positions) {}

    @Override
    public String name() {
        return "list_organization";
    }

    @Override
    public String description() {
        return "List all departments (with the code of the parent department) and positions (job titles) of the"
                + " company. Use it to find department codes for other searches.";
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public Object call(Params p) {
        var all = depts.list();
        var byId = all.stream().collect(java.util.stream.Collectors.toMap(d -> d.id(), d -> d.code()));
        return new Result(
                all.stream()
                        .map(d -> new Dept(
                                d.id(), d.code(), d.name(), d.parentId() == null ? null : byId.get(d.parentId())))
                        .toList(),
                positions.list().stream()
                        .map(x -> new Position(x.code(), x.name()))
                        .toList());
    }
}
