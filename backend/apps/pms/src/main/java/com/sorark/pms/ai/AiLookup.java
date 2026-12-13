package com.sorark.pms.ai;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * AI 工具的参数辅助：AI 用「编码」指定取引先、社員、部署（而不是 UUID），这里换成 ID。
 * 原生 SQL 不会自动排除已删除的数据，必须写 deleted_at is null。
 */
@Component
class AiLookup {

    /** 一次最多返回的行数（工具结果会发给 AI，要控制大小；总件数另外返回） */
    static final int MAX_ROWS = 20;

    private final JdbcClient jdbc;

    AiLookup(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    UUID partner(String code) {
        return find("partner", "code", code, "partner code");
    }

    UUID employee(String code) {
        return find("employee", "code", code, "employee code");
    }

    UUID dept(String code) {
        return find("dept", "code", code, "department code");
    }

    UUID position(String code) {
        return find("job_position", "code", code, "position code");
    }

    /** ID 对应的名称（显示用，修改提案的「修改前」）。没有（null / 已删除）时为 null */
    String name(String table, UUID id) {
        if (id == null) return null;
        return jdbc.sql("select name from " + table + " where id = :id")
                .param("id", id)
                .query(String.class)
                .optional()
                .orElse(null);
    }

    /** ID 对应的编码（把提案的参数规范化为编码）。没有时为 null */
    String code(String table, UUID id) {
        if (id == null) return null;
        return jdbc.sql("select code from " + table + " where id = :id")
                .param("id", id)
                .query(String.class)
                .optional()
                .orElse(null);
    }

    /** プロジェクト番号（P2026-0001 形式）。空白为 null */
    UUID project(String number) {
        return find("project", "number", number, "project number");
    }

    /** 受注番号（J2026-0001 形式）。空白为 null */
    UUID order(String number) {
        return find("sales_order", "number", number, "order number");
    }

    /** 発注番号（H2026-0001 形式）。空白为 null */
    UUID purchaseOrder(String number) {
        return find("purchase_order", "number", number, "purchase order number");
    }

    /** 请求番号（S2026-0001 形式）。空白为 null；下書き没有番号，只能通过一览查找 */
    UUID invoice(String number) {
        return find("invoice", "number", number, "invoice number");
    }

    /** 空白为 null（不筛选），找不到时让 AI 知道是哪个编码有问题。table / column 都是这里写死的，不来自用户输入 */
    private UUID find(String table, String column, String value, String label) {
        if (value == null || value.isBlank()) return null;
        return jdbc.sql("select id from " + table + " where lower(" + column
                        + ") = lower(:value) and deleted_at is null")
                .param("value", value.strip())
                .query(UUID.class)
                .optional()
                .orElseThrow(() -> new IllegalArgumentException("Unknown " + label + ": " + value.strip()));
    }

    static String blank(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
