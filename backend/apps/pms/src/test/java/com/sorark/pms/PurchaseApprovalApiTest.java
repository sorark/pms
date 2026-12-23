package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.raku.system.job.JobWorker;
import jakarta.mail.internet.MimeMultipart;
import jakarta.mail.internet.MimeUtility;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;

/**
 * 発注の承認（下書き → 申請 → 承認で発注済み・注文書 PDF 保存）、承認後の変更で下書きに戻る規則、支払条件の警告、注文書の送付。
 * 申請は事業部長（bucho）、承認は管理者（申請者本人は承認できない）。
 */
class PurchaseApprovalApiTest extends ApiTestSupport {

    @Autowired
    private RecordingMailSender mailSender;

    @Autowired
    private JobWorker worker;

    @AfterEach
    void reset() {
        mailSender.reset();
    }

    private static String today() {
        return LocalDate.now(ZoneId.of("Asia/Tokyo")).toString();
    }

    private String partnerId(String keyword, String token) throws Exception {
        var list =
                body(get("/api/partners/options").param("keyword", keyword).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(list, "$[*].id").getFirst();
    }

    private String request(String token, String status, String unitPrice, String extra) throws Exception {
        return """
                {"partnerId":"%s","title":"承認テスト","contractType":"quasi_mandate","status":"%s",
                 "startDate":"2027-01-01","endDate":"2027-03-31",
                 "deptId":"%s","ownerId":"%s",
                 "lines":[{"item":"PG","unit":"month","unitPrice":"%s","quantity":"3","settlement":"none"}]%s%s}""".formatted(
                        partnerId("テックパートナーズ", token),
                        status,
                        idOf("/api/depts", "SS1", token),
                        idOf("/api/employees/options?keyword=E0003", "E0003", token),
                        unitPrice,
                        // 支払条件（指定がなければ発注先と同じ月末締め翌月末払い）
                        extra.contains("closingDay") ? "" : ",\"closingDay\":31,\"paymentMonth\":1,\"paymentDay\":31",
                        extra);
    }

    private String create(String token) throws Exception {
        return body(json(post("/api/purchase-orders"), token, request(token, "draft", "500000", "")));
    }

    private String update(String token, String id, String status, String unitPrice, String extra) throws Exception {
        int version = JsonPath.read(
                body(get("/api/purchase-orders/" + id).header(HttpHeaders.AUTHORIZATION, token)), "$.version");
        return body(json(
                put("/api/purchase-orders/" + id),
                token,
                request(token, status, unitPrice, ",\"version\":" + version + extra)));
    }

    private String submit(String token, String id) throws Exception {
        int version = JsonPath.read(
                body(get("/api/purchase-orders/" + id).header(HttpHeaders.AUTHORIZATION, token)), "$.version");
        var res = body(json(post("/api/purchase-orders/" + id + "/approval"), token, "{\"version\":" + version + "}"));
        return JsonPath.read(res, "$.id");
    }

    private String pdfText(String id, String token) throws Exception {
        var bytes = mvc.perform(get("/api/purchase-orders/" + id + "/pdf").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsByteArray();
        try (var doc = Loader.loadPDF(bytes)) {
            return new PDFTextStripper().getText(doc);
        }
    }

    @Test
    void approvalMakesItOrderedAndStoresPdf() throws Exception {
        var bucho = login("bucho", "viewer123");
        var admin = adminToken();
        var created = create(bucho);
        String id = JsonPath.read(created, "$.id");
        String number = JsonPath.read(created, "$.number");
        // 支払条件は発注先（月末締め翌月末払い）
        assertThat(JsonPath.<Integer>read(created, "$.closingDay")).isEqualTo(31);
        assertThat(JsonPath.<Object>read(created, "$.paymentWarning")).isNull();
        // 下書きはプレビュー
        assertThat(pdfText(id, bucho)).contains("下書き", "注　文　書", number);

        // 下書きから発注済みには直接できない
        mvc.perform(json(
                        put("/api/purchase-orders/" + id),
                        bucho,
                        request(bucho, "ordered", "500000", ",\"version\":0")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.status").exists());

        var approvalId = submit(bucho, id);
        mvc.perform(get("/api/purchase-orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.approval.id").value(approvalId))
                .andExpect(jsonPath("$.approval.status").value("pending"));
        // 承認中は変更・削除できない
        mvc.perform(json(put("/api/purchase-orders/" + id), bucho, request(bucho, "draft", "500000", ",\"version\":0")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.purchaseInApproval"));
        mvc.perform(delete("/api/purchase-orders/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict());
        // 申請者本人は承認できない
        approval(bucho, approvalId, "approve", null).andExpect(status().isForbidden());

        approval(admin, approvalId, "approve", null).andExpect(status().isOk());
        var ordered = body(get("/api/purchase-orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho));
        assertThat(JsonPath.<String>read(ordered, "$.status")).isEqualTo("ordered");
        assertThat(JsonPath.<String>read(ordered, "$.orderDate")).isEqualTo(today());
        assertThat(JsonPath.<String>read(ordered, "$.orderedByName")).isEqualTo("鈴木 一郎");
        assertThat(JsonPath.<Object>read(ordered, "$.approval")).isNull();
        var pdf = pdfText(id, bucho);
        assertThat(pdf)
                .contains("注　文　書", number, "株式会社テックパートナーズ　御中", "￥1,500,000", "毎月末日締め 翌月末日払い")
                .doesNotContain("下書き");
    }

    @Test
    void backRegisteredOrderKeepsTheEnteredOrderDate() throws Exception {
        var bucho = login("bucho", "viewer123");
        var admin = adminToken();
        // 今日より後の発注日は不可
        var tomorrow = LocalDate.now(ZoneId.of("Asia/Tokyo")).plusDays(1).toString();
        mvc.perform(json(
                        post("/api/purchase-orders"),
                        bucho,
                        request(bucho, "draft", "500000", ",\"orderDate\":\"" + tomorrow + "\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.purchaseOrderDateFuture"))
                .andExpect(jsonPath("$.fieldErrors.orderDate").exists());

        // すでに発注した過去の発注を後から登録：下書きに発注日を入れて申請すると、承認後もその日付
        var created = body(json(
                post("/api/purchase-orders"),
                bucho,
                request(bucho, "draft", "500000", ",\"orderDate\":\"2026-04-01\"")));
        String id = JsonPath.read(created, "$.id");
        assertThat(JsonPath.<String>read(created, "$.orderDate")).isEqualTo("2026-04-01");
        // 下書きの間は変更できる
        var changed = update(bucho, id, "draft", "500000", ",\"orderDate\":\"2026-03-25\"");
        assertThat(JsonPath.<String>read(changed, "$.orderDate")).isEqualTo("2026-03-25");

        approval(admin, submit(bucho, id), "approve", null).andExpect(status().isOk());
        var ordered = body(get("/api/purchase-orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho));
        assertThat(JsonPath.<String>read(ordered, "$.status")).isEqualTo("ordered");
        assertThat(JsonPath.<String>read(ordered, "$.orderDate")).isEqualTo("2026-03-25");
        assertThat(pdfText(id, bucho)).contains("2026年3月25日");

        // 発注済みのあとは発注日を送っても変わらない（備考だけの変更）
        var noted = update(bucho, id, "ordered", "500000", ",\"orderDate\":\"2026-01-01\",\"note\":\"後日登録\"");
        assertThat(JsonPath.<String>read(noted, "$.orderDate")).isEqualTo("2026-03-25");
    }

    @Test
    void changingOrderedContentReturnsToDraft() throws Exception {
        var bucho = login("bucho", "viewer123");
        String id = JsonPath.read(create(bucho), "$.id");
        approval(adminToken(), submit(bucho, id), "approve", null).andExpect(status().isOk());

        // 備考・完了は承認不要
        var noted = update(bucho, id, "ordered", "500000", ",\"note\":\"注文請書受領\"");
        assertThat(JsonPath.<String>read(noted, "$.status")).isEqualTo("ordered");
        var completed = update(bucho, id, "completed", "500000.00", "");
        assertThat(JsonPath.<String>read(completed, "$.status")).isEqualTo("completed");
        assertThat(JsonPath.<String>read(completed, "$.orderDate")).isEqualTo(today());

        // 金額を変えると下書きに戻る（再承認が必要）
        var changed = update(bucho, id, "completed", "550000", "");
        assertThat(JsonPath.<String>read(changed, "$.status")).isEqualTo("draft");
        assertThat(JsonPath.<Object>read(changed, "$.orderDate")).isNull();

        // 差し戻し → 修正 → 再申請 → 承認
        var approvalId = submit(bucho, id);
        approval(adminToken(), approvalId, "return", "単価を確認してください").andExpect(status().isOk());
        var fixed = update(bucho, id, "draft", "520000", "");
        assertThat(JsonPath.<String>read(fixed, "$.status")).isEqualTo("draft");
        var detail = body(get("/api/approvals/" + approvalId).header(HttpHeaders.AUTHORIZATION, bucho));
        int approvalVersion = JsonPath.read(detail, "$.request.version");
        mvc.perform(json(
                        put("/api/purchase-orders/approvals/" + approvalId),
                        bucho,
                        "{\"version\":" + approvalVersion + "}"))
                .andExpect(status().isOk());
        approval(adminToken(), approvalId, "approve", null).andExpect(status().isOk());
        mvc.perform(get("/api/purchase-orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.status").value("ordered"))
                .andExpect(jsonPath("$.amount").value("1560000"));

        // 取消は承認不要、取消した発注は変更できない
        var cancelled = update(bucho, id, "cancelled", "999999", "");
        assertThat(JsonPath.<String>read(cancelled, "$.status")).isEqualTo("cancelled");
        mvc.perform(json(
                        put("/api/purchase-orders/" + id),
                        bucho,
                        request(
                                bucho,
                                "cancelled",
                                "1",
                                ",\"version\":" + JsonPath.<Integer>read(cancelled, "$.version"))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.purchaseCancelled"));
    }

    @Test
    void paymentTermsOver60DaysIsWarnedButSaved() throws Exception {
        var bucho = login("bucho", "viewer123");
        var res = body(json(
                post("/api/purchase-orders"),
                bucho,
                request(bucho, "draft", "500000", ",\"closingDay\":31,\"paymentMonth\":2,\"paymentDay\":10")));
        assertThat(JsonPath.<String>read(res, "$.paymentWarning")).isEqualTo("over_60");
        // 20 日締め翌月 20 日払いは 60 日以内
        String id = JsonPath.read(res, "$.id");
        var ok = update(bucho, id, "draft", "500000", ",\"closingDay\":20,\"paymentMonth\":1,\"paymentDay\":20");
        assertThat(JsonPath.<Object>read(ok, "$.paymentWarning")).isNull();
    }

    @Test
    void sendsOrderSheetAndRecordsDelivery() throws Exception {
        var bucho = login("bucho", "viewer123");
        var list =
                body(get("/api/purchase-orders").param("status", "ordered").header(HttpHeaders.AUTHORIZATION, bucho));
        String id = JsonPath.<List<String>>read(list, "$.list[*].id").getLast();
        assertThat(JsonPath.<List<Object>>read(list, "$.list[*].deliveredOn")).containsOnlyNulls();

        mvc.perform(get("/api/purchase-orders/" + id + "/mail-draft").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.to[0]").value("miho.takeuchi@techpartners.example.com"))
                .andExpect(jsonPath("$.subject").value(org.hamcrest.Matchers.startsWith("【注文書送付】")))
                .andExpect(jsonPath("$.text").value(org.hamcrest.Matchers.containsString("竹内 美穂 様")))
                .andExpect(jsonPath("$.attachmentName")
                        .value(org.hamcrest.Matchers.matchesPattern("注文書_H\\d{4}-0001_株式会社テックパートナーズ\\.pdf")));

        mvc.perform(json(post("/api/purchase-orders/" + id + "/mail"), bucho, """
                        {"to":["miho.takeuchi@techpartners.example.com"],"subject":"注文書送付","text":"お送りします。"}"""))
                .andExpect(status().isAccepted());
        worker.runPending();
        assertThat(mailSender.sent).hasSize(1);
        var parts = (MimeMultipart) mailSender.sent.getFirst().getContent();
        assertThat(MimeUtility.decodeText(parts.getBodyPart(1).getFileName())).startsWith("注文書_H");

        mvc.perform(json(post("/api/purchase-orders/" + id + "/deliveries"), bucho, """
                        {"method":"post","deliveredOn":"%s","note":"原本"}""".formatted(today())))
                .andExpect(status().isCreated());
        mvc.perform(get("/api/purchase-orders/" + id + "/deliveries").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.length()").value(2));
        mvc.perform(get("/api/purchase-orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.deliveredOn").value(today()));

        // 下書きは送付できない、参照のみの人は送れない
        var drafts =
                body(get("/api/purchase-orders").param("status", "draft").header(HttpHeaders.AUTHORIZATION, bucho));
        String draft = JsonPath.<List<String>>read(drafts, "$.list[*].id").getFirst();
        mvc.perform(get("/api/purchase-orders/" + draft + "/mail-draft").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.purchaseNotDeliverable"));
        mvc.perform(get("/api/purchase-orders/" + id + "/mail-draft")
                        .header(HttpHeaders.AUTHORIZATION, login("keiri", "viewer123")))
                .andExpect(status().isForbidden());
    }
}
