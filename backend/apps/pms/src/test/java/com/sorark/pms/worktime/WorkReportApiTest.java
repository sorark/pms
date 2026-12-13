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

    @Autowired
    WorkReportPdfRenderer renderer;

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

    /** PDF の文字。1 ヶ月（毎日 1 行）が 1 ページに収まること */
    private static String text(byte[] pdf) throws Exception {
        try (var doc = org.apache.pdfbox.Loader.loadPDF(pdf)) {
            assertThat(doc.getNumberOfPages()).isEqualTo(1);
            return new org.apache.pdfbox.text.PDFTextStripper().getText(doc);
        }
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
        // 画面と同じく毎日 1 行：作業のない日（11/1 日曜）・祝日（11/23 勤労感謝の日）も並び、休暇は「休暇」列。
        // 半休の日（11/27）は休暇と午後の作業が同じ行。顧客宛てには休暇の備考（私用）は出さない
        var customer = text(pdf);
        assertThat(customer)
                .contains("休暇", "11/1(日)", "11/23(月)", "勤労感謝の日", "11/20(金) 年休", "11/27(金) 半休 13:00 18:00")
                .doesNotContain("私用");
        // 社内用（受注明細なし）：休暇の備考も出す、休暇の日数
        var internal =
                text(mvc.perform(get("/api/work-months/" + id + "/report").header(HttpHeaders.AUTHORIZATION, viewer))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsByteArray());
        assertThat(internal).contains("11/20(金) 年休 私用", "休暇 1.5 日");
        // 残業：案件の標準作業時間（シフト）の外。11/10 は 9:00〜20:00 で 2 時間。顧客宛てにも出す
        assertThat(customer).contains("残業", "休日出勤", "11/10(火) 09:00 20:00 60分 10 2", "うち残業 2 時間");
        assertThat(internal).contains("11/10(火) 09:00 20:00 60分 10 2", "うち残業 2 時間");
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

    /** 長くなる場合（顧客宛て・未承認・31 日・長い宛名・件名・備考、以前のデータで 1 日に作業が 2 件の日）でも 1 ページ、備考は 1 行に省略 */
    @Test
    void theLongestReportStillFitsOnOnePage() throws Exception {
        var month = java.time.YearMonth.of(2026, 12);
        var note = "長い備考".repeat(30);
        var days = new java.util.ArrayList<WorkReportPdfRenderer.ReportDay>();
        for (int d = 1; d <= month.lengthOfMonth(); d++) {
            var work = new WorkReportPdfRenderer.ReportEntry(
                    WorkCategory.ORDER,
                    "J2026-0001",
                    "SE",
                    java.time.LocalTime.of(9, 0),
                    java.time.LocalTime.of(12, 0),
                    0,
                    new java.math.BigDecimal("3"),
                    java.math.BigDecimal.ZERO,
                    java.math.BigDecimal.ONE,
                    note);
            days.add(new WorkReportPdfRenderer.ReportDay(
                    month.atDay(d),
                    "休日".repeat(20),
                    WorkCategory.HALF_PAID_LEAVE,
                    note,
                    d <= 3 ? java.util.List.of(work, work) : java.util.List.of(work)));
        }
        var report = new WorkReportPdfRenderer.Report(
                month,
                "長い氏名の社員",
                new WorkReportPdfRenderer.Target(
                        "株式会社とても長い名前のお客様".repeat(3),
                        "J2026-0001",
                        "とても長い件名の受注".repeat(5),
                        "システム開発支援".repeat(4),
                        new java.math.BigDecimal("140"),
                        new java.math.BigDecimal("180")),
                days,
                new java.math.BigDecimal("186"),
                new java.math.BigDecimal("10"),
                new java.math.BigDecimal("62"),
                false,
                null,
                null);
        var bytes = renderer.render(report, null);
        var pdfText = text(bytes);
        assertThat(pdfText).contains("12/31(木)", "うち休日出勤", "…").doesNotContain(note);
    }
}
