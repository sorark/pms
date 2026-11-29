package com.sorark.raku.system.audit;

import org.springframework.jdbc.core.simple.JdbcClient;

/** 写入操作日志（不参与业务事务：业务失败也要记录）。 */
public class AuditWriter {

    private final JdbcClient jdbc;

    public AuditWriter(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    void writeLog(
            AuditContext ctx,
            String action,
            boolean success,
            String errorCode,
            String ip,
            String userAgent,
            int durationMs) {
        jdbc.sql("""
                insert into sys.audit_log
                    (id, action, target_type, target_id, user_id, username, success, error_code, ip, user_agent, duration_ms)
                values (:id, :action, :targetType, :targetId, :userId, :username, :success, :errorCode, :ip, :userAgent, :durationMs)
                """)
                .param("id", ctx.logId)
                .param("action", action)
                .param("targetType", ctx.targetType)
                .param("targetId", truncate(ctx.targetId, 100))
                .param("userId", ctx.userId, java.sql.Types.OTHER)
                .param("username", truncate(ctx.username, 50))
                .param("success", success)
                .param("errorCode", errorCode)
                .param("ip", truncate(ip, 64))
                .param("userAgent", truncate(userAgent, 300))
                .param("durationMs", durationMs)
                .update();
    }

    static String truncate(String s, int max) {
        return s == null || s.length() <= max ? s : s.substring(0, max);
    }
}
