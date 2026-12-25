package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.raku.system.job.JobWorker;
import jakarta.mail.Message;
import jakarta.mail.internet.MimeMultipart;
import jakarta.mail.internet.MimeUtility;
import jakarta.persistence.EntityManager;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 請求書の送付：確定時の PDF を添付したメール送信（後台任务）、郵送・手渡しの記録、一覧の送付日。
 * 演示データ：10 月分は確定済み（宛先 桜井 一郎）、11 月分は下書き。経理（keiri）は invoice:issue を持つ。
 */
class InvoiceDeliveryApiTest extends ApiTestSupport {

    @Autowired
    private RecordingMailSender mailSender;

    @Autowired
    private JobWorker worker;

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private EntityManager entityManager;

    @AfterEach
    void reset() {
        mailSender.reset();
    }

    private static String today() {
        return LocalDate.now(ZoneId.of("Asia/Tokyo")).toString();
    }

    private String invoiceId(String month, String token) throws Exception {
        return JsonPath.read(
                body(get("/api/invoices").param("month", month).header(HttpHeaders.AUTHORIZATION, token)),
                "$.list[0].id");
    }

    private Object deliveredOn(String month, String token) throws Exception {
        return JsonPath.read(
                body(get("/api/invoices").param("month", month).header(HttpHeaders.AUTHORIZATION, token)),
                "$.list[0].deliveredOn");
    }

    private String sendMail(String id, String token) throws Exception {
        var json = mvc.perform(json(post("/api/invoices/" + id + "/mail"), token, """
                        {"to":["ichiro.sakurai@sakura-systems.example.com"],"cc":["keiri@example.com"],
                         "subject":"請求書送付","text":"請求書をお送りします。"}"""))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("queued"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(json, "$.id");
    }

    @Test
    void mailDraftUsesContactSenderAndTemplate() throws Exception {
        var keiri = login("keiri", "viewer123");
        var id = invoiceId("2026-10", keiri);
        mvc.perform(get("/api/invoices/" + id + "/mail-draft").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.to[0]").value("ichiro.sakurai@sakura-systems.example.com"))
                .andExpect(jsonPath("$.cc[0]").value("keiri@example.com"))
                .andExpect(jsonPath("$.subject")
                        .value(org.hamcrest.Matchers.matchesPattern("【請求書送付】基幹システム保守・開発支援（S\\d{4}-0001）")))
                .andExpect(jsonPath("$.text")
                        .value(org.hamcrest.Matchers.stringContainsInOrder(
                                "株式会社さくらシステムズ", "桜井 一郎 様", "株式会社ソラーク", "￥1,622,500", "2026年11月30日")))
                .andExpect(jsonPath("$.attachmentName")
                        .value(org.hamcrest.Matchers.matchesPattern("請求書_S\\d{4}-0001_株式会社さくらシステムズ\\.pdf")));

        // 既定の署名：送信する本人（ログインユーザー）の部署・氏名・メールと自社の住所・ホームページ。値のない行は出さない
        var text = (String) JsonPath.read(
                body(get("/api/invoices/" + id + "/mail-draft").header(HttpHeaders.AUTHORIZATION, keiri)), "$.text");
        assertThat(text)
                .contains("株式会社ソラーク\n財務経理部　加藤 由美\n〒100-0005　東京都千代田区丸の内 1-1-1 丸の内ビル 10F\n")
                .contains("TEL：03-1234-5678\nMail：keiri@example.com\nhttps://www.sorark.example\n")
                .doesNotContain("{");

        // 自社情報のテンプレート（知らない項目はそのまま）
        var version = (Integer)
                JsonPath.read(body(get("/api/company").header(HttpHeaders.AUTHORIZATION, keiri)), "$.version");
        mvc.perform(json(put("/api/company"), keiri, """
                        {"name":"株式会社ソラーク","bankAccounts":[],"mailSubject":"{請求番号} のご請求",
                         "mailBody":"{担当者} 様\\n{件名} {不明}","version":%d}""".formatted(version)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mailSubject").value("{請求番号} のご請求"));
        mvc.perform(get("/api/invoices/" + id + "/mail-draft").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.subject").value(org.hamcrest.Matchers.matchesPattern("S\\d{4}-0001 のご請求")))
                .andExpect(jsonPath("$.text").value("情報システム部 桜井 一郎 様\n基幹システム保守・開発支援 {不明}"));
    }

    @Test
    void sendsStoredPdfAndRecordsDelivery() throws Exception {
        var keiri = login("keiri", "viewer123");
        var id = invoiceId("2026-10", keiri);
        assertThat(deliveredOn("2026-10", keiri)).isNull();

        sendMail(id, keiri);
        assertThat(mailSender.sent).isEmpty(); // 後台任务で送る
        assertThat(deliveredOn("2026-10", keiri)).isEqualTo(today());
        mvc.perform(get("/api/invoices/" + id + "/deliveries").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$[0].method").value("mail"))
                .andExpect(jsonPath("$[0].mailStatus").value("queued"))
                .andExpect(jsonPath("$[0].cc[0]").value("keiri@example.com"))
                .andExpect(jsonPath("$[0].createdByName").exists());

        worker.runPending();
        assertThat(mailSender.sent).hasSize(1);
        var mail = mailSender.sent.getFirst();
        assertThat(mail.getRecipients(Message.RecipientType.TO)[0].toString())
                .isEqualTo("ichiro.sakurai@sakura-systems.example.com");
        assertThat(mail.getRecipients(Message.RecipientType.CC)[0].toString()).isEqualTo("keiri@example.com");
        assertThat(mail.getSubject()).isEqualTo("請求書送付");
        var parts = (MimeMultipart) mail.getContent();
        assertThat(parts.getBodyPart(0).getContent().toString()).contains("請求書をお送りします。");
        var pdf = parts.getBodyPart(1);
        assertThat(MimeUtility.decodeText(pdf.getFileName())).matches("請求書_S\\d{4}-0001_株式会社さくらシステムズ\\.pdf");
        var original = mvc.perform(get("/api/invoices/" + id + "/pdf").header(HttpHeaders.AUTHORIZATION, keiri))
                .andReturn()
                .getResponse()
                .getContentAsByteArray();
        assertThat(pdf.getInputStream().readAllBytes()).isEqualTo(original);

        entityManager.clear(); // 任务状态由 SQL 更新（测试事务中缓存了送信前的状态）

        mvc.perform(get("/api/invoices/" + id + "/deliveries").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$[0].mailStatus").value("succeeded"));
    }

    @Test
    void failedMailIsNotCountedAsDelivered() throws Exception {
        var keiri = login("keiri", "viewer123");
        var id = invoiceId("2026-10", keiri);
        var jobId = sendMail(id, keiri);
        jdbc.sql("update sys.job set status = 'FAILED', error_message = 'smtp down' where id = cast(:id as uuid)")
                .param("id", jobId)
                .update();
        assertThat(deliveredOn("2026-10", keiri)).isNull();
        mvc.perform(get("/api/invoices/" + id + "/deliveries").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$[0].mailStatus").value("failed"))
                .andExpect(jsonPath("$[0].mailError").value("smtp down"));
    }

    @Test
    void recordsPostAndHandDelivery() throws Exception {
        var keiri = login("keiri", "viewer123");
        var id = invoiceId("2026-10", keiri);
        mvc.perform(json(post("/api/invoices/" + id + "/deliveries"), keiri, """
                        {"method":"post","deliveredOn":"2026-11-01","note":"  原本を郵送  "}"""))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.method").value("post"))
                .andExpect(jsonPath("$.note").value("原本を郵送"))
                .andExpect(jsonPath("$.mailStatus").doesNotExist());
        assertThat(deliveredOn("2026-10", keiri)).isEqualTo("2026-11-01");

        mvc.perform(json(post("/api/invoices/" + id + "/deliveries"), keiri, """
                        {"method":"hand","deliveredOn":"%s"}""".formatted(today())))
                .andExpect(status().isCreated());
        assertThat(deliveredOn("2026-10", keiri)).isEqualTo(today());
        mvc.perform(get("/api/invoices/" + id + "/deliveries").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].method").value("hand"));

        // 未来の日付・メールは手動で記録できない
        var tomorrow = LocalDate.now(ZoneId.of("Asia/Tokyo")).plusDays(1);
        mvc.perform(json(post("/api/invoices/" + id + "/deliveries"), keiri, """
                        {"method":"post","deliveredOn":"%s"}""".formatted(tomorrow)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.deliveredOn").exists());
        mvc.perform(json(post("/api/invoices/" + id + "/deliveries"), keiri, """
                        {"method":"mail","deliveredOn":"2026-11-01"}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.method").exists());
    }

    @Test
    void onlyIssuedInvoicesAndValidRecipients() throws Exception {
        var keiri = login("keiri", "viewer123");
        var draft = invoiceId("2026-11", keiri);
        mvc.perform(get("/api/invoices/" + draft + "/mail-draft").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.invoiceNotDeliverable"));
        mvc.perform(json(post("/api/invoices/" + draft + "/deliveries"), keiri, """
                        {"method":"post","deliveredOn":"2026-11-01"}"""))
                .andExpect(status().isConflict());

        var id = invoiceId("2026-10", keiri);
        mvc.perform(json(post("/api/invoices/" + id + "/mail"), keiri, """
                        {"to":[],"subject":"a","text":"b"}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.to").exists());
        mvc.perform(json(post("/api/invoices/" + id + "/mail"), keiri, """
                        {"to":["not-an-email"],"subject":"a","text":"b"}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['to[0]']").exists());
    }

    @Test
    void sendingRequiresInvoiceIssue() throws Exception {
        var keiri = login("keiri", "viewer123");
        var id = invoiceId("2026-10", keiri);
        // 事業部長は請求書を参照できるが、送付は経理
        var bucho = login("bucho", "viewer123");
        mvc.perform(get("/api/invoices/" + id + "/deliveries").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isOk());
        mvc.perform(get("/api/invoices/" + id + "/mail-draft").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isForbidden());
        mvc.perform(json(post("/api/invoices/" + id + "/mail"), bucho, """
                        {"to":["a@example.com"],"subject":"a","text":"b"}""")).andExpect(status().isForbidden());
        mvc.perform(get("/api/invoices/" + id + "/deliveries")
                        .header(HttpHeaders.AUTHORIZATION, login("member", "viewer123")))
                .andExpect(status().isForbidden());
    }
}
