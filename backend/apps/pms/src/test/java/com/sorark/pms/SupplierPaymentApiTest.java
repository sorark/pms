package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import jakarta.persistence.EntityManager;
import java.nio.charset.Charset;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 支払・買掛金・全銀データ。演示数据：テックパートナーズ（当方負担、振込口座あり）の 10 月分の仕入 2 件のうち
 * PG（660,000）は 11/30 に振込済み、オペレーター（601,920、支払予定日 11/30）は未払い。経理（keiri）が登録する。
 */
class SupplierPaymentApiTest extends ApiTestSupport {

    @Autowired
    private JdbcClient jdbc;

    @Autowired
    private EntityManager entityManager;

    /** 表を直接変更する（テストの準備）。読み込み済みのエンティティは捨てる */
    private void sql(String sql, Object id) {
        entityManager.flush();
        var spec = jdbc.sql(sql);
        if (id != null) spec = spec.param("id", id);
        spec.update();
        entityManager.clear();
    }

    /** 10 月分のオペレーターの仕入（未払い） */
    private String operatorBill(String token) throws Exception {
        var list = body(get("/api/supplier-bills")
                .param("paymentStatus", "open")
                .param("keyword", "オペレーター")
                .header(HttpHeaders.AUTHORIZATION, token));
        assertThat(JsonPath.<Integer>read(list, "$.total")).isEqualTo(1);
        return JsonPath.read(list, "$.list[0].id");
    }

    private String bill(String id, String token) throws Exception {
        return body(get("/api/supplier-bills/" + id).header(HttpHeaders.AUTHORIZATION, token));
    }

    private String payment(String partnerId, String date, String billId, String amount, String fee, Integer version) {
        return """
                {"partnerId":"%s","paymentDate":"%s","method":"transfer","note":" 一部 ",
                 "allocations":[{"billId":"%s","amount":"%s"%s}]%s}""".formatted(
                        partnerId,
                        date,
                        billId,
                        amount,
                        fee == null ? "" : ",\"fee\":\"" + fee + "\"",
                        version == null ? "" : ",\"version\":" + version);
    }

    @Test
    void demoPayablesAndPayments() throws Exception {
        var keiri = login("keiri", "viewer123");
        mvc.perform(get("/api/payables").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rows.length()").value(1))
                .andExpect(jsonPath("$.rows[0].partnerName").value("株式会社テックパートナーズ"))
                .andExpect(jsonPath("$.rows[0].transferFeeBearer").value("ours"))
                .andExpect(jsonPath("$.rows[0].billCount").value(1))
                .andExpect(jsonPath("$.rows[0].balance").value("601920"))
                .andExpect(jsonPath("$.rows[0].overdue").value("601920"))
                .andExpect(jsonPath("$.rows[0].nextDueDate").value("2026-11-30"))
                .andExpect(jsonPath("$.totals[0].balance").value("601920"));
        // 支払予定（残高のある確定した仕入）と支払済みの仕入
        mvc.perform(get("/api/supplier-bills")
                        .param("paymentStatus", "open")
                        .param("dueTo", "2026-12-31")
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].paymentStatus").value("unpaid"))
                .andExpect(jsonPath("$.list[0].balance").value("601920"));
        mvc.perform(get("/api/supplier-bills").param("paymentStatus", "paid").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].paidAmount").value("660000"))
                .andExpect(jsonPath("$.list[0].payments[0].paymentDate").value("2026-11-30"))
                .andExpect(jsonPath("$.list[0].payments[0].method").value("transfer"));
        // 下書きの仕入は支払状況なし
        mvc.perform(get("/api/supplier-bills").param("status", "draft").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.list[0].paymentStatus").doesNotExist());
        mvc.perform(get("/api/supplier-payments").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].amount").value("660000"))
                .andExpect(jsonPath("$.list[0].fee").value("0"))
                .andExpect(jsonPath("$.list[0].method").value("transfer"))
                .andExpect(
                        jsonPath("$.list[0].allocations[0].purchaseOrder.code").exists());

        // 事業部長は仕入を見られるが買掛金・支払は見られない。一般社員はどちらも見られない
        var bucho = login("bucho", "viewer123");
        mvc.perform(get("/api/payables").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/supplier-payments").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isForbidden());
        var member = login("member", "viewer123");
        mvc.perform(get("/api/supplier-bills").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/payables")).andExpect(status().isUnauthorized());
    }

    @Test
    void partialPaymentUpdateDeleteAndReopen() throws Exception {
        var keiri = login("keiri", "viewer123");
        var billId = operatorBill(keiri);
        String partnerId = JsonPath.read(bill(billId, keiri), "$.partnerId");

        // 消込できる仕入
        mvc.perform(get("/api/supplier-payments/open-bills")
                        .param("partnerId", partnerId)
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].balance").value("601920"))
                .andExpect(jsonPath("$[0].overdue").value(true));

        // 一部支払
        var created = mvc.perform(json(
                        post("/api/supplier-payments"),
                        keiri,
                        payment(partnerId, "2026-12-10", billId, "300000", null, null)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.amount").value("300000"))
                .andExpect(jsonPath("$.note").value("一部"))
                .andExpect(jsonPath("$.allocations[0].balance").value("601920"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = JsonPath.read(created, "$.id");
        mvc.perform(get("/api/supplier-bills/" + billId).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.paymentStatus").value("partial"))
                .andExpect(jsonPath("$.balance").value("301920"));

        // 残高を超える消込・小数のある円・別の仕入先は 400
        mvc.perform(json(
                        put("/api/supplier-payments/" + id),
                        keiri,
                        payment(partnerId, "2026-12-10", billId, "601920", "1", 0)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.supplierPaymentOverBalance"))
                .andExpect(jsonPath("$.fieldErrors['allocations[0].amount']").exists());
        mvc.perform(json(
                        put("/api/supplier-payments/" + id),
                        keiri,
                        payment(partnerId, "2026-12-10", billId, "100.5", null, 0)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['allocations[0].amount']").exists());
        mvc.perform(json(post("/api/supplier-payments"), keiri, """
                        {"partnerId":"%s","paymentDate":"2026-12-10","method":"transfer","allocations":[]}""".formatted(partnerId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.allocations").exists());

        // 全額に変更 → 支払済み
        mvc.perform(json(
                        put("/api/supplier-payments/" + id),
                        keiri,
                        payment(partnerId, "2026-12-10", billId, "601920", null, 0)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1));
        var paid = bill(billId, keiri);
        assertThat(JsonPath.<String>read(paid, "$.paymentStatus")).isEqualTo("paid");
        // 古い版本号は 409
        mvc.perform(json(
                        put("/api/supplier-payments/" + id),
                        keiri,
                        payment(partnerId, "2026-12-10", billId, "601920", null, 0)))
                .andExpect(status().isConflict());

        // 支払のある仕入は下書きに戻せない
        int billVersion = JsonPath.read(paid, "$.version");
        mvc.perform(json(
                        post("/api/supplier-bills/" + billId + "/reopen"),
                        keiri,
                        "{\"version\":%d,\"reason\":\"金額誤り\"}".formatted(billVersion)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.supplierBillPaid"));

        // 事業部長は登録できない
        var bucho = login("bucho", "viewer123");
        mvc.perform(delete("/api/supplier-payments/" + id)
                        .param("version", "1")
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isForbidden());

        // 削除すると未払いに戻り、下書きに戻せる
        mvc.perform(delete("/api/supplier-payments/" + id)
                        .param("version", "1")
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNoContent());
        var unpaid = bill(billId, keiri);
        assertThat(JsonPath.<String>read(unpaid, "$.paymentStatus")).isEqualTo("unpaid");
        mvc.perform(json(
                        post("/api/supplier-bills/" + billId + "/reopen"),
                        keiri,
                        "{\"version\":%d,\"reason\":\"金額誤り\"}".formatted(JsonPath.<Integer>read(unpaid, "$.version"))))
                .andExpect(status().isOk());
        mvc.perform(get("/api/supplier-payments/" + id).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNotFound());
    }

    @Test
    void batchWithFeeAndZenginFile() throws Exception {
        var keiri = login("keiri", "viewer123");
        var billId = operatorBill(keiri);
        String partnerId = JsonPath.read(bill(billId, keiri), "$.partnerId");
        // 先方負担にすると自社情報の振込手数料（660 円）を差し引いて振り込む
        sql("update partner set transfer_fee_bearer = 'THEIRS' where id = :id", java.util.UUID.fromString(partnerId));

        var created = mvc.perform(json(
                        post("/api/supplier-payments/batch"),
                        keiri,
                        "{\"paymentDate\":\"2026-12-15\",\"billIds\":[\"%s\"]}".formatted(billId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].amount").value("601260"))
                .andExpect(jsonPath("$[0].fee").value("660"))
                .andExpect(jsonPath("$[0].transferFeeBearer").value("theirs"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = JsonPath.read(created, "$[0].id");
        assertThat(JsonPath.<String>read(bill(billId, keiri), "$.paymentStatus"))
                .isEqualTo("paid");
        // 支払済みの仕入はもう選べない
        mvc.perform(json(
                        post("/api/supplier-payments/batch"),
                        keiri,
                        "{\"paymentDate\":\"2026-12-15\",\"billIds\":[\"%s\"]}".formatted(billId)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.supplierPaymentBillClosed"));

        // 全銀データ：ヘッダー・データ・トレーラー・エンドの 4 レコード（各 120 バイト + CRLF）
        var response = mvc.perform(
                        get("/api/supplier-payments/zengin").param("ids", id).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse();
        assertThat(response.getHeader(HttpHeaders.CONTENT_DISPOSITION)).contains("zengin-20261215.txt");
        var bytes = response.getContentAsByteArray();
        assertThat(bytes).hasSize(4 * 122);
        var lines = new String(bytes, Charset.forName("Shift_JIS")).split("\r\n");
        assertThat(lines).hasSize(4).allSatisfy(l -> assertThat(l).hasSize(120));
        // ヘッダー：総合振込・SJIS・委託者コード・依頼人名（半角カナ）・取組日 12/15・みずほ銀行 丸の内中央支店 普通
        assertThat(lines[0]).startsWith("1210" + "1234567890" + "ｶ)ｿﾗ-ｸ");
        assertThat(lines[0].substring(54, 58)).isEqualTo("1215");
        assertThat(lines[0].substring(58, 77)).isEqualTo("0001ﾐｽﾞﾎ" + " ".repeat(11));
        assertThat(lines[0].substring(77, 80)).isEqualTo("004");
        assertThat(lines[0].substring(95, 103)).isEqualTo("11234567");
        // データ：三菱ＵＦＪ銀行 渋谷 当座 7654321、受取人名（半角カナ）、振込金額 601,260、新規コード 0
        assertThat(lines[1]).startsWith("20005ﾐﾂﾋﾞｼﾕ-ｴﾌｼﾞｴｲ  135");
        assertThat(lines[1].substring(42, 50)).isEqualTo("27654321");
        assertThat(lines[1].substring(50, 80).trim()).isEqualTo("ｶ)ﾃﾂｸﾊﾟ-ﾄﾅ-ｽﾞ");
        assertThat(lines[1].substring(80, 91)).isEqualTo("0000601260" + "0");
        // トレーラー：件数 1・合計 601,260
        assertThat(lines[2]).startsWith("8000001000000601260");
        assertThat(lines[3]).startsWith("9").matches("9 {119}");

        // 振込口座を見られない人は出力できない（事業部長は payable:edit もない）
        var bucho = login("bucho", "viewer123");
        mvc.perform(get("/api/supplier-payments/zengin").param("ids", id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isForbidden());
        // 支払日が異なる支払は同じファイルにできない
        String demoPayment = JsonPath.read(
                body(get("/api/supplier-payments").param("to", "2026-11-30").header(HttpHeaders.AUTHORIZATION, keiri)),
                "$.list[0].id");
        mvc.perform(get("/api/supplier-payments/zengin")
                        .param("ids", id, demoPayment)
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.zenginDateMixed"));
        // 振込元が未設定
        sql("""
                        update company_profile set payer_client_code = null, payer_client_name = null,
                          payer_bank_code = null, payer_bank_name = null, payer_branch_code = null,
                          payer_branch_name = null, payer_account_type = null, payer_account_number = null""", null);
        mvc.perform(get("/api/supplier-payments/zengin").param("ids", id).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.zenginPayerMissing"));
    }

    @Test
    void companyPayerSettings() throws Exception {
        var keiri = login("keiri", "viewer123");
        var company = body(get("/api/company").header(HttpHeaders.AUTHORIZATION, keiri));
        assertThat(JsonPath.<String>read(company, "$.payer.clientCode")).isEqualTo("1234567890");
        assertThat(JsonPath.<String>read(company, "$.payer.branchName")).isEqualTo("丸の内中央");
        assertThat(JsonPath.<String>read(company, "$.transferFee")).isEqualTo("660");
        int version = JsonPath.read(company, "$.version");
        var body = """
                {"name":"株式会社ソラーク","bankAccounts":[],"transferFee":"%s","version":%d,
                 "payer":{"clientCode":"%s","clientName":"ｶ)そらーく","bankCode":"0009","bankName":"x",
                          "branchCode":"%s","branchName":"x","accountType":"checking","accountNumber":"12"}}""";
        // 支店がマスタにない・委託者コードの桁数違い
        mvc.perform(json(put("/api/company"), keiri, body.formatted("660", version, "1234567890", "999")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['payer.branchCode']").exists());
        mvc.perform(json(put("/api/company"), keiri, body.formatted("660", version, "123", "001")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['payer.clientCode']").exists());
        // 名称はマスタのもの、依頼人名は全角カナに変換、口座番号は 7 桁
        var branch = JsonPath.<String>read(
                body(get("/api/banks/0009/branches").header(HttpHeaders.AUTHORIZATION, keiri)), "$[0].code");
        mvc.perform(json(put("/api/company"), keiri, body.formatted("440", version, "0000000001", branch)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.payer.bankName").value("三井住友銀行"))
                .andExpect(jsonPath("$.payer.clientName").value("カ)ソラーク"))
                .andExpect(jsonPath("$.payer.accountNumber").value("0000012"))
                .andExpect(jsonPath("$.transferFee").value("440"));
    }
}
