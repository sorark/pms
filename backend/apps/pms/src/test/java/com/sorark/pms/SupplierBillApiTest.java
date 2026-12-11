package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/**
 * 仕入：発注から作成（人月 1・時間 0）、稼働時間の精算、消費税の端数処理、経理の確定・下書きに戻す（通知）、権限、検査。
 * 演示数据：PG 要員の発注（人月 600,000、140〜180h、超過 3,700・控除 4,300）と オペレーターの発注（時間 3,600）、
 * 10 月分は確定、11 月分は下書き。登録は事業部長（bucho、purchase:edit）、確定は経理（keiri、payable:edit）。
 */
class SupplierBillApiTest extends ApiTestSupport {

    private String purchaseId(String keyword, String token) throws Exception {
        var list = body(get("/api/purchase-orders").param("keyword", keyword).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(list, "$.list[*].id").getFirst();
    }

    private String bill(String id, String token) throws Exception {
        return body(get("/api/supplier-bills/" + id).header(HttpHeaders.AUTHORIZATION, token));
    }

    private String generate(String purchaseId, String month, String token) throws Exception {
        return body(json(
                post("/api/supplier-bills/generate"),
                token,
                "{\"purchaseOrderId\":\"%s\",\"month\":\"%s\"}".formatted(purchaseId, month)));
    }

    /** 下書きの明細の稼働時間・数量・端数処理を変えて保存する */
    private org.springframework.test.web.servlet.ResultActions save(
            String bill, String token, String workHours, String quantity, String rounding) throws Exception {
        var line = JsonPath.<Map<String, Object>>read(bill, "$.lines[0]");
        var body = """
                {"purchaseOrderId":"%s","billingMonth":"%s","billDate":"%s","supplierInvoiceNo":"INV-1",
                 "taxRounding":"%s","version":%s,
                 "lines":[{"id":"%s","purchaseLineId":"%s","item":"%s","unit":"%s","unitPrice":"%s",
                           "quantity":"%s","taxCategory":"standard"%s}]}""".formatted(
                        JsonPath.read(bill, "$.purchaseOrderId"),
                        JsonPath.read(bill, "$.billingMonth"),
                        JsonPath.read(bill, "$.billDate"),
                        rounding,
                        JsonPath.<Integer>read(bill, "$.version"),
                        line.get("id"),
                        line.get("purchaseLineId"),
                        line.get("item"),
                        line.get("unit"),
                        line.get("unitPrice"),
                        quantity == null ? line.get("quantity") : quantity,
                        workHours == null ? "" : ",\"workHours\":\"" + workHours + "\"");
        return mvc.perform(json(put("/api/supplier-bills/" + JsonPath.read(bill, "$.id")), token, body));
    }

    private org.springframework.test.web.servlet.ResultActions confirm(String id, String token) throws Exception {
        int version = JsonPath.read(bill(id, token), "$.version");
        return mvc.perform(
                json(post("/api/supplier-bills/" + id + "/confirm"), token, "{\"version\":" + version + "}"));
    }

    @Test
    void demoBillsAreListedByMonth() throws Exception {
        var keiri = login("keiri", "viewer123");
        mvc.perform(get("/api/supplier-bills")
                        .param("month", "2026-10")
                        .param("sort", "total.desc")
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.list[0].status").value("confirmed"))
                // PG：168h は精算範囲内 → 600,000 + 税 60,000
                .andExpect(jsonPath("$.list[0].subtotal").value("600000"))
                .andExpect(jsonPath("$.list[0].total").value("660000"))
                .andExpect(jsonPath("$.list[0].lines[0].settlementAmount").value("0"))
                .andExpect(jsonPath("$.list[0].partnerInvoiceNumber").exists())
                // オペレーター：152h × 3,600
                .andExpect(jsonPath("$.list[1].subtotal").value("547200"))
                .andExpect(jsonPath("$.list[1].tax").value("54720"));
        // 11 月の PG は 185.5h → 超過 5.5h × 3,700
        mvc.perform(get("/api/supplier-bills")
                        .param("month", "2026-11")
                        .param("status", "draft")
                        .param("keyword", "PG")
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].lines[0].settlementAmount").value("20350"))
                .andExpect(jsonPath("$.list[0].subtotal").value("620350"));
        // 一般社員は参照できない
        var member = login("member", "viewer123");
        mvc.perform(get("/api/supplier-bills").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
    }

    @Test
    void generateSettleConfirmAndReopen() throws Exception {
        var bucho = login("bucho", "viewer123");
        var keiri = login("keiri", "viewer123");
        var pg = purchaseId("基幹システム保守", bucho);

        // 12 月はまだ仕入がないので候補に出る
        var candidates = body(get("/api/supplier-bills/candidates")
                .param("month", "2026-12")
                .header(HttpHeaders.AUTHORIZATION, bucho));
        assertThat(JsonPath.<List<String>>read(candidates, "$[*].purchaseOrderId"))
                .contains(pg);

        var bill = generate(pg, "2026-12", bucho);
        String id = JsonPath.read(bill, "$.id");
        assertThat(JsonPath.<String>read(bill, "$.number")).matches("B\\d{4}-\\d{4}");
        assertThat(JsonPath.<String>read(bill, "$.status")).isEqualTo("draft");
        assertThat(JsonPath.<String>read(bill, "$.billDate")).isEqualTo("2026-12-31");
        // 発注の支払条件（月末締め翌月末払い）
        assertThat(JsonPath.<String>read(bill, "$.dueDate")).isEqualTo("2027-01-31");
        assertThat(JsonPath.<String>read(bill, "$.lines[0].quantity")).isEqualTo("1");
        assertThat(JsonPath.<String>read(bill, "$.lines[0].employee.code")).isEqualTo("B0001");
        assertThat(JsonPath.<String>read(bill, "$.lines[0].lowerHours")).isEqualTo("140");
        assertThat(JsonPath.<Object>read(bill, "$.lines[0].settlementAmount")).isNull();
        assertThat(JsonPath.<List<String>>read(
                        body(get("/api/supplier-bills/candidates")
                                .param("month", "2026-12")
                                .header(HttpHeaders.AUTHORIZATION, bucho)),
                        "$[*].purchaseOrderId"))
                .doesNotContain(pg);

        // 同じ発注・同じ月は一件
        mvc.perform(json(
                        post("/api/supplier-bills/generate"),
                        bucho,
                        "{\"purchaseOrderId\":\"%s\",\"month\":\"2026-12\"}".formatted(pg)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.billingMonth").exists());

        // 稼働時間未入力では確定できない
        confirm(id, keiri)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.supplierBillHoursRequired"));

        // 130.25h → 控除 9.75h × 4,300 = 41,925。消費税 55,807.5 は切り上げで 55,808
        var saved = save(bill, bucho, "130.25", null, "up")
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat(JsonPath.<String>read(saved, "$.lines[0].settlementAmount")).isEqualTo("-41925");
        assertThat(JsonPath.<String>read(saved, "$.subtotal")).isEqualTo("558075");
        assertThat(JsonPath.<String>read(saved, "$.tax")).isEqualTo("55808");
        assertThat(JsonPath.<String>read(saved, "$.total")).isEqualTo("613883");
        assertThat(JsonPath.<String>read(saved, "$.taxRounding")).isEqualTo("up");

        // 確定は経理だけ
        confirm(id, bucho).andExpect(status().isForbidden());
        var confirmed = body(json(
                post("/api/supplier-bills/" + id + "/confirm"),
                keiri,
                "{\"version\":" + JsonPath.<Integer>read(saved, "$.version") + "}"));
        assertThat(JsonPath.<String>read(confirmed, "$.status")).isEqualTo("confirmed");
        assertThat(JsonPath.<String>read(confirmed, "$.confirmedByName")).isEqualTo("加藤 由美");

        // 確定後は変更・削除できない
        save(confirmed, bucho, "150", null, "down")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.supplierBillNotDraft"));
        mvc.perform(delete("/api/supplier-bills/" + id)
                        .param("version", String.valueOf(JsonPath.<Integer>read(confirmed, "$.version")))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict());

        // 経理が下書きに戻すと、登録した人に通知
        var reopened = body(json(
                post("/api/supplier-bills/" + id + "/reopen"),
                keiri,
                "{\"version\":%d,\"reason\":\"稼働時間が違います\"}".formatted(JsonPath.<Integer>read(confirmed, "$.version"))));
        assertThat(JsonPath.<String>read(reopened, "$.status")).isEqualTo("draft");
        assertThat(JsonPath.<Object>read(reopened, "$.confirmedAt")).isNull();
        mvc.perform(get("/api/notifications")
                        .header(HttpHeaders.AUTHORIZATION, bucho)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(jsonPath("$.list[0].title")
                        .value("仕入 %s（2026-12）が下書きに戻されました：稼働時間が違います"
                                .formatted(JsonPath.<String>read(bill, "$.number"))));

        // 下書きは削除できる
        mvc.perform(delete("/api/supplier-bills/" + id)
                        .param("version", String.valueOf(JsonPath.<Integer>read(reopened, "$.version")))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/supplier-bills/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNotFound());
    }

    @Test
    void validatesOrderMonthAndLines() throws Exception {
        var bucho = login("bucho", "viewer123");
        var pg = purchaseId("基幹システム保守", bucho);
        // 発注期間外の月
        mvc.perform(json(
                        post("/api/supplier-bills/generate"),
                        bucho,
                        "{\"purchaseOrderId\":\"%s\",\"month\":\"2027-05\"}".formatted(pg)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.billingMonth").exists());
        // 下書きの発注には登録できない
        var draft = purchaseId("ナレッジ検索", bucho);
        mvc.perform(json(
                        post("/api/supplier-bills/generate"),
                        bucho,
                        "{\"purchaseOrderId\":\"%s\",\"month\":\"2027-01\"}".formatted(draft)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.supplierBillOrderStatus"));

        // 時間単位の明細は数量 0 で作られ、0 のままでは確定できない
        var operator = purchaseId("データ入力支援", bucho);
        var bill = body(json(post("/api/supplier-bills"), bucho, """
                {"purchaseOrderId":"%s","billingMonth":"2026-09","billDate":"2026-09-30",
                 "lines":[{"purchaseLineId":"%s","item":"オペレーター","unit":"hour","unitPrice":"3600",
                           "quantity":"0","taxCategory":"standard"},
                          {"item":"交通費","unit":"lot","unitPrice":"12345","quantity":"1","taxCategory":"standard"}]}""".formatted(
                        operator,
                        JsonPath.<String>read(
                                body(get("/api/purchase-orders/" + operator).header(HttpHeaders.AUTHORIZATION, bucho)),
                                "$.lines[0].id"))));
        String id = JsonPath.read(bill, "$.id");
        // 端数処理（既定は切り捨て）：12,345 × 10% = 1,234.5 → 1,234
        assertThat(JsonPath.<String>read(bill, "$.tax")).isEqualTo("1234");
        assertThat(JsonPath.<String>read(bill, "$.lines[0].employee.code")).isEqualTo("B0002");
        assertThat(JsonPath.<Object>read(bill, "$.lines[1].employee")).isNull();
        var keiri = login("keiri", "viewer123");
        confirm(id, keiri)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.supplierBillQuantityZero"));

        // 発注と対象月は変えられない
        mvc.perform(json(put("/api/supplier-bills/" + id), bucho, """
                        {"purchaseOrderId":"%s","billingMonth":"2026-08","billDate":"2026-09-30","version":0,
                         "lines":[{"item":"x","unit":"lot","unitPrice":"1","quantity":"1","taxCategory":"standard"}]}""".formatted(operator)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.billingMonth").exists());
        // 別の発注の明細は選べない
        mvc.perform(json(put("/api/supplier-bills/" + id), bucho, """
                        {"purchaseOrderId":"%s","billingMonth":"2026-09","billDate":"2026-09-30","version":0,
                         "lines":[{"purchaseLineId":"%s","item":"x","unit":"lot","unitPrice":"1","quantity":"1",
                                   "taxCategory":"standard"}]}""".formatted(operator, java.util.UUID.randomUUID())))
                .andExpect(status().isBadRequest())
                .andExpect(
                        jsonPath("$['fieldErrors']['lines[0].purchaseLineId']").exists());

        // 仕入のある発注は削除できない
        int version = JsonPath.read(
                body(get("/api/purchase-orders/" + operator).header(HttpHeaders.AUTHORIZATION, bucho)), "$.version");
        mvc.perform(delete("/api/purchase-orders/" + operator)
                        .param("version", String.valueOf(version))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.purchaseHasBills"));
    }
}
