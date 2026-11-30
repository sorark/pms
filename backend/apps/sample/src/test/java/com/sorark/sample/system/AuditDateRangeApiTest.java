package com.sorark.sample.system;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import com.sorark.sample.ApiTestSupport;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/** 按日期查询时刻数据：「一天」按业务时区（raku.system.time-zone = Asia/Tokyo）划分，而不是 UTC 或服务器时区。 */
class AuditDateRangeApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    /** UTC 2026-01-01 15:30 = 日本时间 2026-01-02 00:30 */
    @BeforeEach
    void insertLogNearMidnight() {
        jdbc.sql("""
                        insert into sys.audit_log (id, action, success, duration_ms, created_at)
                        values (:id, 'tz.test', true, 0, :at)
                        """)
                .param("id", UUID.randomUUID())
                .param("at", java.sql.Timestamp.from(Instant.parse("2026-01-01T15:30:00Z")))
                .update();
    }

    private void expectTotal(String date, int total) throws Exception {
        mvc.perform(get("/api/system/audit-logs")
                        .param("action", "tz.test")
                        .param("from", date)
                        .param("to", date)
                        .header(HttpHeaders.AUTHORIZATION, adminToken()))
                .andExpect(jsonPath("$.total").value(total));
    }

    @Test
    void dayBoundaryFollowsBusinessTimeZone() throws Exception {
        expectTotal("2026-01-02", 1);
        expectTotal("2026-01-01", 0);
    }
}
