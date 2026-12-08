package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.invoice.InvoiceDunningService;
import com.sorark.raku.system.job.JobService;
import com.sorark.raku.system.job.JobWorker;
import jakarta.persistence.EntityManager;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 売掛金残高（取引先別・年齢別）と督促（期限超過の通知）。演示データの請求書は入金済み・下書きなので、
 * SQL で未入金の確定した請求書を作る：10 月分を入金 0・支払期限 45 日前、11 月分を確定（期限 10 日後）。
 */
class ReceivableApiTest extends ApiTestSupport {

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private EntityManager entityManager;

    @Autowired
    private InvoiceDunningService dunning;

    @Autowired
    private JobService jobs;

    @Autowired
    private JobWorker worker;

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Tokyo"));

    @BeforeEach
    void outstandingInvoices() {
        jdbc.sql("""
                        update invoice set paid_amount = 0, due_date = :due, invoice_date = :due - 30
                        where billing_month = date '2026-10-01'""").param("due", TODAY.minusDays(45)).update();
        jdbc.sql("delete from payment_allocation").update();
        jdbc.sql("""
                        update invoice set status = 'ISSUED', number = 'S9999-0001', bill_to_name = '株式会社さくらシステムズ',
                               invoice_date = :today, due_date = :due
                        where billing_month = date '2026-11-01'""").param("today", TODAY).param("due", TODAY.plusDays(10)).update();
        entityManager.clear();
    }

    @Test
    void summaryByPartnerAndAging() throws Exception {
        var keiri = login("keiri", "viewer123");
        mvc.perform(get("/api/receivables").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.asOf").value(TODAY.toString()))
                .andExpect(jsonPath("$.rows.length()").value(1))
                .andExpect(jsonPath("$.rows[0].partnerName").value("株式会社さくらシステムズ"))
                .andExpect(jsonPath("$.rows[0].currency").value("JPY"))
                .andExpect(jsonPath("$.rows[0].invoiceCount").value(2))
                .andExpect(jsonPath("$.rows[0].oldestDueDate")
                        .value(TODAY.minusDays(45).toString()))
                .andExpect(jsonPath("$.rows[0].aging.notDue").value("1650000"))
                .andExpect(jsonPath("$.rows[0].aging.overdue30").value("0"))
                .andExpect(jsonPath("$.rows[0].aging.overdue60").value("1622500"))
                .andExpect(jsonPath("$.rows[0].aging.overdueOver60").value("0"))
                .andExpect(jsonPath("$.rows[0].aging.total").value("3272500"))
                .andExpect(jsonPath("$.totals[0].invoiceCount").value(2))
                .andExpect(jsonPath("$.totals[0].aging.total").value("3272500"));

        // 一部入金・取消は残高に反映する
        jdbc.sql("update invoice set paid_amount = 1622500 - 100 where billing_month = date '2026-10-01'")
                .update();
        jdbc.sql("update invoice set status = 'CANCELLED' where billing_month = date '2026-11-01'")
                .update();
        mvc.perform(get("/api/receivables").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.rows[0].invoiceCount").value(1))
                .andExpect(jsonPath("$.rows[0].aging.total").value("100"));

        // 一覧の「未結清」：残高のある確定した請求書
        jdbc.sql("update invoice set status = 'ISSUED' where billing_month = date '2026-11-01'")
                .update();
        mvc.perform(get("/api/invoices").param("payment", "outstanding").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(2));
    }

    @Test
    void exportsCsv() throws Exception {
        var keiri = login("keiri", "viewer123");
        var job = body(post("/api/receivables/export")
                .header(HttpHeaders.AUTHORIZATION, keiri)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"));
        String id = JsonPath.read(job, "$.id");
        worker.runPending();
        var done = body(get("/api/jobs/" + id)
                .header(HttpHeaders.AUTHORIZATION, keiri)
                .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"));
        assertThat((String) JsonPath.read(done, "$.status")).isEqualTo("succeeded");
        assertThat((String) JsonPath.read(done, "$.title")).isEqualTo("売掛金残高の出力");
        String fileId = JsonPath.read(done, "$.resultFile.id");
        var csv = new String(
                mvc.perform(get("/api/files/" + fileId + "/content").header(HttpHeaders.AUTHORIZATION, keiri))
                        .andReturn()
                        .getResponse()
                        .getContentAsByteArray(),
                StandardCharsets.UTF_8);
        var lines = csv.replace("﻿", "").strip().split("\r\n");
        assertThat(lines[0]).isEqualTo("取引先コード,取引先,通貨,件数,最古の支払期限,期限内,1〜30日超過,31〜60日超過,61日以上超過,合計");
        assertThat(lines[1]).endsWith(",株式会社さくらシステムズ,JPY,2," + TODAY.minusDays(45) + ",1650000,0,1622500,0,3272500");
        assertThat(lines[2]).isEqualTo("合計,,JPY,2,,1650000,0,1622500,0,3272500");
    }

    private List<String> notified() {
        return jdbc.sql("""
                        select u.username from sys.notification n join sys.app_user u on u.id = n.user_id
                        where n.type = 'invoice.overdue' order by u.username""").query(String.class).list();
    }

    @Test
    void dunningNotifiesSalesAndAccountingOncePerInvoice() throws Exception {
        assertThat(dunning.notifyOverdue()).isEqualTo(1); // 期限内の 11 月分は対象外
        var users = notified();
        assertThat(users).contains("keiri").doesNotHaveDuplicates();
        var count = users.size();

        // 2 回目は通知しない（定時任务の再実行・翌日）
        entityManager.clear();
        assertThat(dunning.notifyOverdue()).isZero();
        assertThat(notified()).hasSize(count);

        // 経理担当の通知：番号・取引先・期限・残高（本人の言語で表示）
        var keiri = login("keiri", "viewer123");
        mvc.perform(get("/api/notifications")
                        .header(HttpHeaders.AUTHORIZATION, keiri)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(jsonPath("$.list[0].title")
                        .value("請求書 S2026-0001（株式会社さくらシステムズ）の支払期限 " + TODAY.minusDays(45) + " を過ぎています。未入金 ￥1,622,500"))
                .andExpect(jsonPath("$.list[0].link").exists());

        // 定時任务として実行（対象がなければ 0 件）
        var job = jobs.submit("invoice.dunning", null);
        worker.runPending();
        var done = body(get("/api/jobs/" + job.id()).header(HttpHeaders.AUTHORIZATION, adminToken()));
        assertThat((String) JsonPath.read(done, "$.status")).isEqualTo("succeeded");
    }

    @Test
    void requiresInvoiceView() throws Exception {
        mvc.perform(get("/api/receivables").header(HttpHeaders.AUTHORIZATION, login("member", "viewer123")))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/receivables").header(HttpHeaders.AUTHORIZATION, login("bucho", "viewer123")))
                .andExpect(status().isOk());
    }
}
