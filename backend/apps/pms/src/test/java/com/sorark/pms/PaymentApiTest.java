package com.sorark.pms;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/**
 * 入金・消込（参照 invoice:view、登録 payment:edit = 経理）。演示データ：10 月分の請求書に 11/30 入金（手数料 660 円）で入金済み。
 */
class PaymentApiTest extends ApiTestSupport {

    private String invoice(String month, String token) throws Exception {
        return body(get("/api/invoices").param("month", month).header(HttpHeaders.AUTHORIZATION, token));
    }

    /** 11 月分の下書きに稼働時間（精算なし）を入れて確定する。合計 1,650,000 */
    private String issueNovember(String keiri) throws Exception {
        var list = invoice("2026-11", keiri);
        String id = JsonPath.read(list, "$.list[0].id");
        var current = body(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, keiri));
        var saved = body(json(put("/api/invoices/" + id), keiri, InvoiceApiTest.request(current, "160", "160")));
        int version = JsonPath.read(saved, "$.version");
        issueByApproval(login("bucho", "viewer123"), id, version);
        mvc.perform(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.status").value("issued"))
                .andExpect(jsonPath("$.total").value("1650000"))
                .andExpect(jsonPath("$.paymentStatus").value("unpaid"));
        return id;
    }

    private static String payment(String partner, String amount, String allocations, Integer version) {
        return """
                {"partnerId":"%s","paymentDate":"2026-12-25","amount":"%s","method":"transfer",
                 "allocations":%s,"version":%s}""".formatted(partner, amount, allocations, version);
    }

    @Test
    void demoPaymentSettlesOctoberInvoiceWithFee() throws Exception {
        var keiri = login("keiri", "viewer123");
        mvc.perform(get("/api/invoices").param("month", "2026-10").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.list[0].paidAmount").value("1622500"))
                .andExpect(jsonPath("$.list[0].balance").value("0"))
                .andExpect(jsonPath("$.list[0].paymentStatus").value("paid"))
                .andExpect(jsonPath("$.list[0].overdue").value(false))
                .andExpect(jsonPath("$.list[0].payments[0].amount").value("1621840"))
                .andExpect(jsonPath("$.list[0].payments[0].fee").value("660"));
        mvc.perform(get("/api/payments").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].partner.name").value("株式会社さくらシステムズ"))
                .andExpect(jsonPath("$.list[0].allocatedAmount").value("1621840"))
                .andExpect(jsonPath("$.list[0].unallocatedAmount").value("0"))
                .andExpect(jsonPath("$.list[0].allocations[0].invoiceTitle").value("基幹システム保守・開発支援"));
        // キーワードは顧客コードでも探せる
        mvc.perform(get("/api/payments").param("keyword", "T00001").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(1));
        mvc.perform(get("/api/payments").param("keyword", "T00002").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(0));
        // 下書きには入金状況がない
        mvc.perform(get("/api/invoices").param("month", "2026-11").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.list[0].paymentStatus").doesNotExist());
    }

    @Test
    void allocatePartiallyThenFullyWithFee() throws Exception {
        var keiri = login("keiri", "viewer123");
        var id = issueNovember(keiri);
        String partner = JsonPath.read(invoice("2026-11", keiri), "$.list[0].partnerId");

        // 消込できる請求書：10 月分は入金済みなので 11 月分だけ
        mvc.perform(get("/api/payments/open-invoices")
                        .param("partnerId", partner)
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(id))
                .andExpect(jsonPath("$[0].balance").value("1650000"));

        // 一部入金
        var first = body(json(post("/api/payments"), keiri, payment(partner, "1000000", """
                [{"invoiceId":"%s","amount":"1000000"}]""".formatted(id), null)));
        String firstId = JsonPath.read(first, "$.id");
        mvc.perform(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.paymentStatus").value("partial"))
                .andExpect(jsonPath("$.balance").value("650000"))
                .andExpect(jsonPath("$.version").value(2)); // 入金では請求書の版本号は変わらない

        // 残高を超える消込・入金額を超える消込はその項目のエラー
        mvc.perform(json(post("/api/payments"), keiri, payment(partner, "700000", """
                        [{"invoiceId":"%s","amount":"700000"}]""".formatted(id), null)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.paymentOverBalance"))
                .andExpect(jsonPath("$.fieldErrors['allocations[0].amount']").exists());
        mvc.perform(json(post("/api/payments"), keiri, payment(partner, "500000", """
                        [{"invoiceId":"%s","amount":"649340","fee":"660"}]""".formatted(id), null)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.allocations").exists());
        mvc.perform(json(post("/api/payments"), keiri, payment(partner, "649340", """
                        [{"invoiceId":"%s","amount":"649340.5"}]""".formatted(id), null)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['allocations[0].amount']").exists());

        // 残り：手数料 660 円を差し引いて入金 → 入金済み
        var second = body(json(post("/api/payments"), keiri, payment(partner, "649340", """
                [{"invoiceId":"%s","amount":"649340","fee":"660"}]""".formatted(id), null)));
        mvc.perform(get("/api/invoices").param("payment", "paid").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(2));
        // 消込済みの請求書は取消できない
        mvc.perform(json(post("/api/invoices/" + id + "/cancel"), keiri, "{\"version\":2,\"reason\":\"取消\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.invoiceHasPayments"));

        // 2 回目の入金を削除 → 一部入金に戻る
        mvc.perform(delete("/api/payments/" + JsonPath.read(second, "$.id"))
                        .param("version", "0")
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/invoices").param("payment", "partial").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.list[0].id").value(id));

        // 1 回目の消込を外す → 未入金、入金は未消込
        mvc.perform(json(put("/api/payments/" + firstId), keiri, payment(partner, "1000000", "[]", 0)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unallocatedAmount").value("1000000"))
                .andExpect(jsonPath("$.version").value(1));
        mvc.perform(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.paymentStatus").value("unpaid"))
                .andExpect(jsonPath("$.paidAmount").value("0"));
        mvc.perform(get("/api/payments").param("unallocated", "true").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].id").value(firstId));
        // 古い版本号の更新は 409
        mvc.perform(json(put("/api/payments/" + firstId), keiri, payment(partner, "1000000", "[]", 0)))
                .andExpect(status().isConflict());
        // 取消は消込がなくなればできる
        mvc.perform(json(post("/api/invoices/" + id + "/cancel"), keiri, "{\"version\":2,\"reason\":\"取消\"}"))
                .andExpect(status().isOk());
    }

    @Test
    void overdueAndInvalidAllocations() throws Exception {
        var keiri = login("keiri", "viewer123");
        // 10 月分の入金を削除すると、支払期限（11/30）を過ぎた未入金になる
        var payments = body(get("/api/payments").header(HttpHeaders.AUTHORIZATION, keiri));
        String paymentId = JsonPath.read(payments, "$.list[0].id");
        mvc.perform(delete("/api/payments/" + paymentId).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isBadRequest()); // version がない
        mvc.perform(delete("/api/payments/" + paymentId).param("version", "0").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/invoices").param("payment", "overdue").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].overdue").value(true));
        mvc.perform(get("/api/invoices").param("payment", "late").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isBadRequest());

        // 下書きの請求書・同じ請求書の重複は消込できない
        var november = invoice("2026-11", keiri);
        String draft = JsonPath.read(november, "$.list[0].id");
        String partner = JsonPath.read(november, "$.list[0].partnerId");
        mvc.perform(json(post("/api/payments"), keiri, payment(partner, "1000", """
                        [{"invoiceId":"%s","amount":"1000"}]""".formatted(draft), null)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.paymentInvoiceNotOpen"));
        String october = JsonPath.read(invoice("2026-10", keiri), "$.list[0].id");
        mvc.perform(json(post("/api/payments"), keiri, payment(partner, "2000", """
                        [{"invoiceId":"%s","amount":"1000"},{"invoiceId":"%s","amount":"1000"}]""".formatted(october, october), null)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['allocations[1].invoiceId']").exists());
        // 消込額・手数料とも 0 は不可
        mvc.perform(json(post("/api/payments"), keiri, payment(partner, "1000", """
                        [{"invoiceId":"%s","amount":"0","fee":"0"}]""".formatted(october), null)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.paymentAllocationZero"));
    }

    @Test
    void permissions() throws Exception {
        var keiri = login("keiri", "viewer123");
        String partner = JsonPath.read(invoice("2026-10", keiri), "$.list[0].partnerId");
        // 受注担当は参照のみ、一般社員は参照もできない
        var bucho = login("bucho", "viewer123");
        mvc.perform(get("/api/payments").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isOk());
        mvc.perform(json(post("/api/payments"), bucho, payment(partner, "1000", "[]", null)))
                .andExpect(status().isForbidden());
        var member = login("member", "viewer123");
        mvc.perform(get("/api/payments").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/payments")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/payments/00000000-0000-0000-0000-000000000000").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNotFound());
    }
}
