package com.sorark.pms.ai;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;
import com.sorark.pms.PmsPermissions;
import com.sorark.raku.ai.action.AiActionService;
import com.sorark.raku.ai.tool.AiChart;
import com.sorark.raku.ai.tool.AiMaskedText;
import com.sorark.raku.ai.tool.AiQuery;
import com.sorark.raku.ai.tool.AiTool;
import com.sorark.raku.system.RakuSystemProperties;
import java.math.BigDecimal;
import java.sql.Array;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * AI 写 SQL 查询数据库（text-to-SQL）。检索工具回答不了的条件、汇总、排名等由它回答。
 *
 * <p>安全（多层）：
 *
 * <ul>
 *   <li>只能读 {@code ai} schema 的视图（V15）：不含个人信息与系统内部表，已排除逻辑删除的数据
 *   <li>按当前用户的查看权限 {@code SET LOCAL ROLE pms_ai_r<n>}：没有权限的视图在数据库层面读不到；说明中也只列出可用的视图
 *   <li>只读事务、执行时间上限、只允许一条 SELECT（拒绝 {@code ;}、{@code set_config}、Unicode 转义标识符），执行后一律回滚
 *   <li>结果中出现的社员姓名一律换成代号（按值替换：列的别名、拼接都不影响）
 * </ul>
 *
 * <p>执行的 SQL 显示在回答下方（{@link AiQuery}），数字来自数据库。
 */
@Component
public class SqlQueryTool implements AiTool<SqlQueryTool.Params> {

    private static final Logger log = LoggerFactory.getLogger(SqlQueryTool.class);

    static final int MAX_ROWS = 100;
    static final int MAX_SQL_LENGTH = 4000;
    static final int TIMEOUT_MS = 5000;

    /** 视图 → 需要的权限（null 为所有人）与角色的位 */
    private record ViewAccess(String permission, int bit) {}

    private static final Map<String, ViewAccess> VIEWS = Map.ofEntries(
            Map.entry("departments", new ViewAccess(null, 0)),
            Map.entry("positions", new ViewAccess(null, 0)),
            Map.entry("partners", new ViewAccess(PmsPermissions.PARTNER_VIEW, 1)),
            Map.entry("employees", new ViewAccess(PmsPermissions.EMPLOYEE_VIEW, 2)),
            Map.entry("orders", new ViewAccess(PmsPermissions.ORDER_VIEW, 4)),
            Map.entry("order_lines", new ViewAccess(PmsPermissions.ORDER_VIEW, 4)),
            Map.entry("invoices", new ViewAccess(PmsPermissions.INVOICE_VIEW, 8)),
            Map.entry("invoice_lines", new ViewAccess(PmsPermissions.INVOICE_VIEW, 8)),
            Map.entry("payments", new ViewAccess(PmsPermissions.INVOICE_VIEW, 8)),
            Map.entry("payment_allocations", new ViewAccess(PmsPermissions.INVOICE_VIEW, 8)),
            Map.entry("purchase_orders", new ViewAccess(PmsPermissions.PURCHASE_VIEW, 16)),
            Map.entry("purchase_order_lines", new ViewAccess(PmsPermissions.PURCHASE_VIEW, 16)));

    private static final List<String> PERMISSION_BITS = List.of(
            PmsPermissions.PARTNER_VIEW,
            PmsPermissions.EMPLOYEE_VIEW,
            PmsPermissions.ORDER_VIEW,
            PmsPermissions.INVOICE_VIEW,
            PmsPermissions.PURCHASE_VIEW);

    private static final Pattern START = Pattern.compile("^\\(*\\s*(select|with)\\b", Pattern.CASE_INSENSITIVE);

    private final JdbcTemplate jdbc;
    private final TransactionTemplate tx;
    private final RakuSystemProperties system;
    private volatile Map<String, String> catalog;

    SqlQueryTool(JdbcTemplate jdbc, PlatformTransactionManager transactionManager, RakuSystemProperties system) {
        this.jdbc = jdbc;
        this.tx = new TransactionTemplate(transactionManager);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.tx.setReadOnly(true);
        this.system = system;
    }

    public record ChartSpec(
            @JsonPropertyDescription("Chart title in the user's language")
            String title,

            @JsonPropertyDescription("Unit of the values (e.g. JPY, persons, orders); optional")
            String unit,

            @JsonPropertyDescription("Result column used as categories (x axis), e.g. month or department")
            String categoryColumn,

            @JsonPropertyDescription("Numeric result columns to plot (1 to 5); each becomes a series")
            List<String> valueColumns) {}

    public record Params(
            @JsonPropertyDescription("What this query finds, in the user's language (shown to the user with the SQL)")
            String purpose,

            @JsonPropertyDescription("One PostgreSQL SELECT statement on the views listed in the tool description")
            String sql,

            @JsonPropertyDescription("Optional: draw the result as a chart (at most " + AiChart.MAX_CATEGORIES
                    + " rows). The screen draws it from the same numbers.")
            ChartSpec chart) {}

    /**
     * @param rows 每行的值与 columns 对应（金额等数值为字符串）
     * @param truncated 结果超过 {@value #MAX_ROWS} 行时为 true（只返回前 {@value #MAX_ROWS} 行）
     */
    public record Result(
            List<String> columns,
            List<List<Object>> rows,
            int rowCount,
            boolean truncated,
            AiChart chart,
            AiQuery query) {}

    @Override
    public String name() {
        return "query_database";
    }

    @Override
    public String description() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        var sb = new StringBuilder("""
                Run one read-only SQL query (PostgreSQL) on the views below and get the result rows. Use it when the \
                search tools cannot answer: any condition, aggregation, ranking, period comparison, joins.
                Rules:
                - One SELECT (or WITH ... SELECT) statement. Use only the views below (no schema prefix needed).
                - Filter and aggregate in SQL (WHERE, GROUP BY, COUNT, SUM, ORDER BY, LIMIT) instead of fetching \
                many rows; at most %d rows are returned.
                - Amounts are numeric with a currency column: group by currency when summing.
                - current_date is today in the business time zone.
                - Names of employees come back as codes like [[P:3f9a0c1d]]. When you mention a person, also select the \
                name column (name, owner_name, employee_name) and copy its code exactly; never write a [[P:...]] \
                code yourself. You may filter by a name the user wrote (e.g. name like '%%...%%').
                - Answer from the rows only. If a column you need does not exist, say that the data is not available.
                - Optionally set chart to draw the result (category column + numeric columns).
                Views (column type, notes):
                """.formatted(MAX_ROWS));
        catalog().forEach((view, text) -> {
            var access = VIEWS.get(view);
            if (access != null && AiActionService.permitted(access.permission(), auth)) sb.append(text);
        });
        return sb.toString();
    }

    @Override
    public Class<Params> paramsType() {
        return Params.class;
    }

    @Override
    public Object call(Params p) {
        var sql = validate(p.sql());
        var role = currentRole();
        var names = personNames();
        long started = System.nanoTime();
        var raw = run(sql, role, names, MAX_ROWS + 1);
        log.info(
                "AI SQL: role={}, rows={}, ms={}, sql={}",
                role,
                raw.rows().size(),
                (System.nanoTime() - started) / 1_000_000,
                sql.replaceAll("\\s+", " "));

        var truncated = raw.rows().size() > MAX_ROWS;
        var rows = new ArrayList<List<Object>>();
        for (var r : raw.rows().subList(0, Math.min(MAX_ROWS, raw.rows().size()))) {
            var row = new ArrayList<Object>(r.size());
            for (var v : r) row.add(mask(v, names));
            rows.add(row);
        }
        var chart = p.chart() == null ? null : chart(p.chart(), raw, names);
        var purpose = p.purpose() == null || p.purpose().isBlank()
                ? "SQL"
                : p.purpose().strip();
        return new Result(raw.columns(), rows, rows.size(), truncated, chart, new AiQuery(purpose, sql));
    }

    /** 检查并整理 SQL（问题用英文告诉 AI，由它改写） */
    static String validate(String sql) {
        if (sql == null || sql.isBlank()) throw new IllegalArgumentException("sql is required");
        var s = sql.strip();
        while (s.endsWith(";")) s = s.substring(0, s.length() - 1).strip();
        if (s.length() > MAX_SQL_LENGTH)
            throw new IllegalArgumentException("SQL is too long (max " + MAX_SQL_LENGTH + " characters)");
        if (s.contains(";")) throw new IllegalArgumentException("Only one statement is allowed (no ';')");
        if (!START.matcher(s).find()) throw new IllegalArgumentException("Only a SELECT statement is allowed");
        var lower = s.toLowerCase(Locale.ROOT);
        if (lower.contains("set_config") || lower.contains("u&"))
            throw new IllegalArgumentException("set_config and Unicode-escaped identifiers are not allowed");
        return s;
    }

    /** 当前用户的查看权限组合 → 角色编号（超级管理员为全部） */
    static int roleBits(Authentication auth) {
        int bits = 0;
        for (int i = 0; i < PERMISSION_BITS.size(); i++)
            if (AiActionService.permitted(PERMISSION_BITS.get(i), auth)) bits |= 1 << i;
        return bits;
    }

    /** 当前用户对应的数据库角色 */
    static String currentRole() {
        return "pms_ai_r" + roleBits(SecurityContextHolder.getContext().getAuthentication());
    }

    /** 当前用户能否读该视图 */
    static boolean permitted(String view) {
        var access = VIEWS.get(view);
        return access != null
                && AiActionService.permitted(
                        access.permission(), SecurityContextHolder.getContext().getAuthentication());
    }

    record RawResult(List<String> columns, List<List<Object>> rows) {}

    /** 以 role 的权限只读执行（最多 maxRows 行）；SQL 的错误为 IllegalArgumentException（姓名换成 [name]） */
    RawResult run(String sql, String role, Set<String> names, int maxRows) {
        try {
            return tx.execute(status -> {
                // 不论成功与否都回滚：查询中对会话设置的任何修改都不会留到连接池中
                status.setRollbackOnly();
                return jdbc.execute((ConnectionCallback<RawResult>) con -> query(con, sql, role, maxRows));
            });
        } catch (DataAccessException e) {
            var cause = e.getMostSpecificCause();
            // 错误信息中可能带有数据的值：姓名不发给 AI
            var message = firstLine(cause.getMessage());
            for (var name : names) message = message.replace(name, "[name]");
            throw new IllegalArgumentException("SQL error: " + message);
        }
    }

    private RawResult query(Connection con, String sql, String role, int maxRows) throws SQLException {
        try (var st = con.createStatement()) {
            st.execute("set transaction read only");
            st.execute("set local statement_timeout = " + TIMEOUT_MS);
            st.execute("set local search_path = ai");
            st.execute("set local role " + role);
        }
        try (var ps = con.prepareStatement("select set_config('timezone', ?, true)")) {
            ps.setString(1, system.zone().getId());
            ps.execute();
        }
        try (var st = con.createStatement()) {
            st.setMaxRows(maxRows);
            try (var rs = st.executeQuery(sql)) {
                var meta = rs.getMetaData();
                var columns = new ArrayList<String>();
                for (int i = 1; i <= meta.getColumnCount(); i++) columns.add(meta.getColumnLabel(i));
                var rows = new ArrayList<List<Object>>();
                while (rs.next()) {
                    var row = new ArrayList<Object>(columns.size());
                    for (int i = 1; i <= columns.size(); i++) row.add(value(rs.getObject(i)));
                    rows.add(row);
                }
                return new RawResult(columns, rows);
            }
        }
    }

    /** JSON 中的值：数值（含金额）为字符串，时刻为 UTC 的 ISO 8601，其他为文字 */
    private static Object value(Object v) throws SQLException {
        return switch (v) {
            case null -> null;
            case BigDecimal d -> d.toPlainString();
            case Integer i -> i;
            case Long l -> l;
            case Short s -> (int) s;
            case Boolean b -> b;
            case Double d -> BigDecimal.valueOf(d).toPlainString();
            case Float f -> BigDecimal.valueOf(f).toPlainString();
            case Timestamp t -> t.toInstant().toString();
            case OffsetDateTime t -> t.toInstant().toString();
            case Array a -> String.valueOf(List.of((Object[]) a.getArray()));
            default -> v.toString();
        };
    }

    private static Object mask(Object v, Set<String> names) {
        if (!(v instanceof String s)) return v;
        List<String> found = null;
        for (var name : names) {
            if (s.contains(name)) {
                if (found == null) found = new ArrayList<>();
                found.add(name);
            }
        }
        return found == null ? s : new AiMaskedText(s, found);
    }

    private static AiChart chart(ChartSpec spec, RawResult raw, Set<String> names) {
        var category = raw.columns().indexOf(spec.categoryColumn());
        if (category < 0) throw new IllegalArgumentException("chart.categoryColumn is not a result column");
        if (spec.valueColumns() == null || spec.valueColumns().isEmpty())
            throw new IllegalArgumentException("chart.valueColumns is required");
        if (raw.rows().size() > AiChart.MAX_CATEGORIES)
            throw new IllegalArgumentException(
                    "Too many rows for a chart (max " + AiChart.MAX_CATEGORIES + "); aggregate further");
        var categories = new ArrayList<String>();
        var person = false;
        for (var r : raw.rows()) {
            var c = r.get(category) == null
                    ? StatsSupport.NONE
                    : r.get(category).toString();
            if (mask(c, names) instanceof AiMaskedText) person = true;
            categories.add(c);
        }
        var series = new ArrayList<AiChart.Series>();
        for (var column : spec.valueColumns()) {
            var index = raw.columns().indexOf(column);
            if (index < 0)
                throw new IllegalArgumentException("chart.valueColumns: '" + column + "' is not a result column");
            var values = new ArrayList<BigDecimal>();
            for (var r : raw.rows()) {
                var v = r.get(index);
                try {
                    values.add(v == null ? null : new BigDecimal(v.toString()));
                } catch (NumberFormatException e) {
                    throw new IllegalArgumentException("chart.valueColumns: '" + column + "' is not numeric");
                }
            }
            series.add(new AiChart.Series(column, values));
        }
        var title = spec.title() == null || spec.title().isBlank()
                ? ""
                : spec.title().strip();
        var chart = new AiChart(title, spec.unit(), categories, series, false);
        return person ? chart.withPersonCategories() : chart;
    }

    /** 社员姓名（含已删除的社员）：结果中出现时换成代号 */
    Set<String> personNames() {
        return new HashSet<>(jdbc.queryForList(
                "select distinct name from employee where name is not null and length(name) > 1", String.class));
    }

    /** 视图的说明（视图名 → 文字），来自数据库的 comment；启动后第一次使用时读取 */
    Map<String, String> catalog() {
        var c = catalog;
        if (c != null) return c;
        var result = new LinkedHashMap<String, StringBuilder>();
        jdbc.query("""
                select c.relname as view, obj_description(c.oid) as view_comment,
                       a.attname as column, format_type(a.atttypid, a.atttypmod) as type,
                       col_description(c.oid, a.attnum) as column_comment
                from pg_class c
                join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'ai'
                join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                where c.relkind = 'v'
                order by c.relname, a.attnum
                """, rs -> {
            var view = rs.getString("view");
            var sb = result.computeIfAbsent(view, v -> {
                var b = new StringBuilder("\n").append(v);
                try {
                    var comment = rs.getString("view_comment");
                    if (comment != null) b.append(": ").append(comment);
                } catch (SQLException e) {
                    throw new IllegalStateException(e);
                }
                return b.append('\n');
            });
            sb.append("  - ").append(rs.getString("column")).append(' ').append(shortType(rs.getString("type")));
            var comment = rs.getString("column_comment");
            if (comment != null) sb.append(" — ").append(comment);
            sb.append('\n');
        });
        var map = new LinkedHashMap<String, String>();
        result.forEach((k, v) -> map.put(k, v.toString()));
        catalog = java.util.Collections.unmodifiableMap(map);
        return catalog;
    }

    private static String shortType(String type) {
        if (type.startsWith("character varying")) return "text";
        if (type.startsWith("numeric")) return "numeric";
        if (type.startsWith("timestamp with time zone")) return "timestamptz";
        return type;
    }

    private static String firstLine(String message) {
        if (message == null) return "unknown";
        var line = message.lines().findFirst().orElse(message);
        return line.length() > 300 ? line.substring(0, 300) : line;
    }
}
