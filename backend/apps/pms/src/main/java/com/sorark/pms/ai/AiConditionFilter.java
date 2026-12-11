package com.sorark.pms.ai;

import com.sorark.raku.ai.AiPermissions;
import com.sorark.raku.ai.action.AiActionService;
import com.sorark.raku.core.error.ApiException;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

/**
 * 一览画面的「AI 条件」：检索表单表达不了的条件（如「入社1年以上」），由 AI 写成 {@code ai} 视图上的 SQL 条件式
 * （WHERE 的内容），一览接口用 {@link #ids} 换成 ID 再过滤。
 *
 * <p>条件式来自 URL（用户可以改写），所以与 {@link SqlQueryTool} 同样以用户的权限对应的只读角色执行：
 * 读不到没有权限的视图、原始表与系统表，只读、超时、执行后回滚。需要 AI 的使用权限。
 */
@Component
public class AiConditionFilter {

    private static final Logger log = LoggerFactory.getLogger(AiConditionFilter.class);

    /** 一次最多的件数（超过时请用户缩小条件） */
    static final int MAX_IDS = 5000;

    static final int MAX_LENGTH = 2000;

    /** 可以用 AI 条件的一览（视图名） */
    static final List<String> TARGETS =
            List.of("employees", "partners", "orders", "invoices", "payments", "purchase_orders");

    private final SqlQueryTool sql;

    AiConditionFilter(SqlQueryTool sql) {
        this.sql = sql;
    }

    /** 交给 AI 的说明：条件式的写法与可用的列（前端放进 AI 筛选的请求） */
    public String description(String view) {
        check(view);
        var catalog = sql.catalog();
        var sb = new StringBuilder()
                .append("A PostgreSQL boolean expression used as WHERE (...) on the view ")
                .append(view)
                .append(" (one row per record of this list). Write only the expression: no WHERE keyword, no semicolon,"
                        + " no comments. Use it only for conditions the fields cannot express, and do not repeat"
                        + " the field conditions in it. current_date is today. Example: hire_date <= current_date"
                        + " - interval '1 year'. Text matching: ilike '%...%'.\n")
                .append(catalog.getOrDefault(view, ""));
        var others = catalog.keySet().stream()
                .filter(v -> !v.equals(view) && SqlQueryTool.permitted(v))
                .toList();
        if (!others.isEmpty())
            sb.append("Other views usable in subqueries (e.g. code in (select owner_code from orders ...)): ")
                    .append(String.join(", ", others))
                    .append('\n');
        return sb.toString();
    }

    /** 满足条件式的 ID（条件式不正确、件数太多时为 400） */
    public Set<UUID> ids(String view, String where) {
        check(view);
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (!AiActionService.permitted(AiPermissions.USE, auth))
            throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
        var expression = validate(where);
        SqlQueryTool.RawResult raw;
        try {
            raw = sql.run(
                    "select id from " + view + " where (" + expression + ")",
                    SqlQueryTool.currentRole(),
                    Set.of(),
                    MAX_IDS + 1);
        } catch (IllegalArgumentException e) {
            // 条件式不正确、没有权限的视图、超时：用户可以删除该条件
            log.info("AI condition failed: view={}, {}", view, e.getMessage());
            throw ApiException.badRequest("error.aiConditionInvalid");
        }
        if (raw.rows().size() > MAX_IDS)
            throw new ApiException(HttpStatus.BAD_REQUEST, "error.aiConditionTooBroad", MAX_IDS);
        var ids = new HashSet<UUID>();
        for (var row : raw.rows()) ids.add(UUID.fromString(String.valueOf(row.getFirst())));
        return ids;
    }

    private static void check(String view) {
        if (!TARGETS.contains(view)) throw ApiException.notFound("error.notFound");
        if (!SqlQueryTool.permitted(view)) throw new ApiException(HttpStatus.FORBIDDEN, "error.forbidden");
    }

    static String validate(String where) {
        var s = where == null ? "" : where.strip();
        var lower = s.toLowerCase(Locale.ROOT);
        if (s.isEmpty()
                || s.length() > MAX_LENGTH
                || s.contains(";")
                || s.contains("--")
                || s.contains("/*")
                || lower.contains("set_config")
                || lower.contains("u&")) throw ApiException.badRequest("error.aiConditionInvalid");
        return s;
    }
}
