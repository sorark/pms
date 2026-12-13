package com.sorark.pms.worktime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sorark.pms.ApiTestSupport;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 作業時間 第 3 阶段①：稼働率（受注作業 ÷ 合計）と作業報告書 PDF（顧客宛て・社内用、閲覧権限）。
 * 演示数据：田中（E0005）2026-11 は受注作業 143 時間（祝日・年休・半休・残業を含む）で承認済み、山本（B0001）は前半だけ入力した未提出。
 */
class WorkReportApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private UUID monthId(String code) {
        return jdbc.sql("""
                        select wm.id from work_month wm join employee e on e.id = wm.employee_id
                        where e.code = :code and wm.month = date '2026-11-01'""").param("code", code).query(UUID.class).single();
    }

    private UUID lineId(String code) {
        return jdbc.sql("""
                        select l.line_id from sales_order_line l join employee e on e.id = l.employee_id
                        where e.code = :code and l.deleted_at is null limit 1""").param("code", code).query(UUID.class).single();
    }

    @Test
    void utilizationIsOrderHoursOverTotalHours() throws Exception {
        var bucho = login("bucho", "viewer123");
        mvc.perform(get("/api/work-months")
                        .param("month", "2026-11")
                        .param("keyword", "E0005")
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.list[0].orderHours").value("143.00"))
                .andExpect(jsonPath("$.list[0].utilization").value("100.0"));
        // 作業がない社員は null
        mvc.perform(get("/api/work-months")
                        .param("month", "2026-11")
                        .param("keyword", "E0001")
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.list[0].orderHours").value("0.00"))
                .andExpect(jsonPath("$.list[0].utilization").doesNotExist());
        mvc.perform(get("/api/work-months/" + monthId("E0005")).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.orderHours").value("143.00"))
                .andExpect(jsonPath("$.utilization").value("100.0"));
    }

    @Test
    void theEmployeeAndViewersCanOpenWorkReports() throws Exception {
        var viewer = login("viewer", "viewer123");
        var id = monthId("E0005");
        // 顧客宛て（受注明細を指定）
        var pdf = mvc.perform(get("/api/work-months/" + id + "/report")
                        .param("orderLineId", lineId("E0005").toString())
                        .header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andExpect(header().string(
                                HttpHeaders.CONTENT_DISPOSITION,
                                org.hamcrest.Matchers.containsString(
                                        "%E4%BD%9C%E6%A5%AD%E5%A0%B1%E5%91%8A%E6%9B%B8"))) // 作業報告書
                .andReturn()
                .getResponse()
                .getContentAsByteArray();
        assertThat(new String(pdf, 0, 5)).isEqualTo("%PDF-");
        // 社内用（受注明細なし）
        mvc.perform(get("/api/work-months/" + id + "/report").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk());
        // 存在しない受注明細
        mvc.perform(get("/api/work-months/" + id + "/report")
                        .param("orderLineId", UUID.randomUUID().toString())
                        .header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.orderLineId").exists());

        // 未承認（山本）は部長が見られる。他人の作業表は一般社員には見せない
        var yamamoto = monthId("B0001");
        mvc.perform(get("/api/work-months/" + yamamoto + "/report")
                        .header(HttpHeaders.AUTHORIZATION, login("bucho", "viewer123")))
                .andExpect(status().isOk());
        mvc.perform(get("/api/work-months/" + yamamoto + "/report").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/work-months/" + yamamoto + "/report")).andExpect(status().isUnauthorized());
    }
}
