package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/**
 * 請求書（参照・下書き作成は受注担当と経理、確定・取消は経理）。演示データ：基幹システム保守・開発支援の 10 月分（確定）と 11 月分（下書き）。
 */
class InvoiceApiTest extends ApiTestSupport {

    /** 今年の請求番号 */
    private static String number(int no) {
        return "S%d-%04d".formatted(LocalDate.now(ZoneId.of("Asia/Tokyo")).getYear(), no);
    }

    private String orderId(String title, String token) throws Exception {
        var list = body(get("/api/orders").param("keyword", title).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(list, "$.list[?(@.title=='" + title + "')].id")
                .getFirst();
    }

    @org.springframework.beans.factory.annotation.Autowired
    private org.springframework.jdbc.core.simple.JdbcClient jdbc;

    @org.springframework.beans.factory.annotation.Autowired
    private jakarta.persistence.EntityManager entityManager;

    /** 取消の通知（宛先のユーザー名） */
    private List<String> cancelNotices() {
        return jdbc.sql("""
                        select u.username from sys.notification n join sys.app_user u on u.id = n.user_id
                         where n.type = 'invoice.cancelled'""").query(String.class).list();
    }

    private String invoice(String month, String token) throws Exception {
        return body(get("/api/invoices").param("month", month).header(HttpHeaders.AUTHORIZATION, token));
    }

    /** 下書きの請求書を、明細の稼働時間・数量を変えて保存する JSON に組み立てる */
    static String request(String invoiceJson, String hours0, String hours1) {
        var lines = JsonPath.<List<Object>>read(invoiceJson, "$.lines");
        var sb = new StringBuilder("[");
        for (int i = 0; i < lines.size(); i++) {
            var p = "$.lines[" + i + "].";
            if (i > 0) sb.append(',');
            sb.append("""
                    {"id":"%s","orderLineId":"%s","item":"%s","unit":"%s","unitPrice":"%s","quantity":"%s","taxCategory":"standard","workHours":%s}""".formatted(
                            JsonPath.read(invoiceJson, p + "id"),
                            JsonPath.read(invoiceJson, p + "orderLineId"),
                            JsonPath.read(invoiceJson, p + "item"),
                            JsonPath.read(invoiceJson, p + "unit"),
                            JsonPath.read(invoiceJson, p + "unitPrice"),
                            JsonPath.read(invoiceJson, p + "quantity"),
                            i == 0 ? hours0 : hours1));
        }
        sb.append(']');
        return """
                {"partnerId":"%s","contactId":%s,"orderId":"%s","title":"%s","billingMonth":"%s",
                 "invoiceDate":"%s","dueDate":"%s","lines":%s,"version":%d}""".formatted(
                        JsonPath.read(invoiceJson, "$.partnerId"),
                        quoted(JsonPath.read(invoiceJson, "$.contactId")),
                        JsonPath.read(invoiceJson, "$.orderId"),
                        JsonPath.read(invoiceJson, "$.title"),
                        JsonPath.read(invoiceJson, "$.billingMonth"),
                        JsonPath.read(invoiceJson, "$.invoiceDate"),
                        JsonPath.read(invoiceJson, "$.dueDate"),
                        sb,
                        JsonPath.<Integer>read(invoiceJson, "$.version"));
    }

    private static String quoted(Object v) {
        return v == null ? "null" : "\"" + v + "\"";
    }

    @Test
    void demoInvoiceTotalsSettlementAndTaxes() throws Exception {
        var keiri = login("keiri", "viewer123");
        // キーワードは顧客コードでも探せる（演示の請求書は 2 件ともさくらシステムズ）
        mvc.perform(get("/api/invoices").param("keyword", "T001").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(2));
        mvc.perform(get("/api/invoices").param("keyword", "T003").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/invoices").param("month", "2026-10").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].number").value(number(1)))
                .andExpect(jsonPath("$.list[0].status").value("issued"))
                .andExpect(jsonPath("$.list[0].billingMonth").value("2026-10"))
                .andExpect(jsonPath("$.list[0].invoiceDate").value("2026-10-31"))
                // さくらシステムズ：末締め翌月末払い
                .andExpect(jsonPath("$.list[0].dueDate").value("2026-11-30"))
                .andExpect(jsonPath("$.list[0].order.number")
                        .value("J%d-0001"
                                .formatted(
                                        LocalDate.now(ZoneId.of("Asia/Tokyo")).getYear())))
                .andExpect(jsonPath("$.list[0].customerOrderNo").value("SK-2026-0042"))
                // SE 185h：5h × 5,000 の超過、PG 130h：10h × 5,000 の控除
                .andExpect(jsonPath("$.list[0].lines[0].settlementAmount").value("25000"))
                .andExpect(jsonPath("$.list[0].lines[0].lowerHours").value("140"))
                .andExpect(jsonPath("$.list[0].lines[1].settlementAmount").value("-50000"))
                .andExpect(jsonPath("$.list[0].lines[1].note").value("山本 直樹"))
                .andExpect(jsonPath("$.list[0].subtotal").value("1475000"))
                .andExpect(jsonPath("$.list[0].tax").value("147500"))
                .andExpect(jsonPath("$.list[0].total").value("1622500"))
                .andExpect(jsonPath("$.list[0].taxes[0].rate").value(10))
                .andExpect(jsonPath("$.list[0].taxes[0].base").value("1475000"))
                .andExpect(jsonPath("$.list[0].billTo.name").value("株式会社さくらシステムズ"))
                .andExpect(jsonPath("$.list[0].billTo.contact").value("情報システム部 桜井 一郎"));

        // 受注の請求状況：確定 1,475,000、下書き（11 月分）1,500,000
        var order = orderId("基幹システム保守・開発支援", keiri);
        mvc.perform(get("/api/invoices/order-billing").param("orderId", order).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.orderAmount").value("18000000"))
                .andExpect(jsonPath("$.issuedAmount").value("1475000"))
                .andExpect(jsonPath("$.draftAmount").value("1500000"))
                .andExpect(jsonPath("$.remainingAmount").value("16525000"))
                .andExpect(jsonPath("$.over").value(false));

        // 一般社員は参照できない
        var member = login("member", "viewer123");
        mvc.perform(get("/api/invoices").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
    }

    /** 一式の明細は期間の終わりの月に受注の数量で自動請求する（仕入と同じ）。どの月でも請求済みなら再び請求しない */
    @Test
    void lotLinesAreInvoicedInTheMonthTheirPeriodEnds() throws Exception {
        var bucho = login("bucho", "viewer123");
        var order = orderId("基幹システム保守（年間）", bucho);
        jdbc.sql("""
                        update sales_order_line set unit = 'LOT', quantity = 1, unit_price = 500000, amount = 500000,
                          end_date = :end where order_id = :order""")
                .param("end", LocalDate.parse("2026-12-31"))
                .param("order", java.util.UUID.fromString(order))
                .update();
        entityManager.clear();

        List<String> november = JsonPath.read(
                body(get("/api/invoices/candidates")
                        .param("month", "2026-11")
                        .header(HttpHeaders.AUTHORIZATION, bucho)),
                "$[*].orderId");
        assertThat(november).doesNotContain(order);
        mvc.perform(get("/api/invoices/candidates").param("month", "2026-12").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$[?(@.orderId=='" + order + "')].billableLines")
                        .value(1));
        var created = body(json(post("/api/invoices/generate"), bucho, """
                {"month":"2026-12","orderIds":["%s"]}""".formatted(order)));
        assertThat((String) JsonPath.read(created, "$[0].lines[0].unit")).isEqualTo("lot");
        assertThat((String) JsonPath.read(created, "$[0].lines[0].quantity")).isEqualTo("1");
        assertThat((String) JsonPath.read(created, "$[0].subtotal")).isEqualTo("500000");

        // 期間を延ばしても、請求済みの一式は翌月に再び請求しない
        jdbc.sql("update sales_order_line set end_date = :end where order_id = :order")
                .param("end", LocalDate.parse("2027-01-31"))
                .param("order", java.util.UUID.fromString(order))
                .update();
        entityManager.clear();
        mvc.perform(get("/api/invoices/candidates").param("month", "2027-01").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$[?(@.orderId=='" + order + "')].invoicedLines")
                        .value(1));
        mvc.perform(json(post("/api/invoices/generate"), bucho, """
                        {"month":"2027-01","orderIds":["%s"]}""".formatted(order)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$", empty()));
    }

    @Test
    void generateFromOrdersIssueAndCancel() throws Exception {
        var bucho = login("bucho", "viewer123"); // 事業部長：下書きの作成・編集のみ
        var keiri = login("keiri", "viewer123"); // 経理：確定・取消
        var order = orderId("基幹システム保守・開発支援", bucho);

        // 12 月の候補：人月の明細が 2 行、未請求
        var candidates = body(
                get("/api/invoices/candidates").param("month", "2026-12").header(HttpHeaders.AUTHORIZATION, bucho));
        List<String> titles = JsonPath.read(candidates, "$[*].title");
        assertThat(titles).contains("基幹システム保守・開発支援", "基幹システム保守（年間）");
        mvc.perform(get("/api/invoices/candidates").param("month", "2026-12").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$[?(@.orderId=='" + order + "')].billableLines")
                        .value(2))
                .andExpect(jsonPath("$[?(@.orderId=='" + order + "')].invoicedLines")
                        .value(0));

        var created = body(json(post("/api/invoices/generate"), bucho, """
                {"month":"2026-12","orderIds":["%s"]}""".formatted(order)));
        String id = JsonPath.read(created, "$[0].id");
        mvc.perform(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.status").value("draft"))
                .andExpect(jsonPath("$.number").isEmpty())
                .andExpect(jsonPath("$.lines", hasSize(2)))
                .andExpect(jsonPath("$.lines[0].quantity").value("1"))
                .andExpect(jsonPath("$.lines[0].settlementAmount").isEmpty())
                .andExpect(jsonPath("$.invoiceDate").value("2026-12-31"))
                .andExpect(jsonPath("$.dueDate").value("2027-01-31"))
                .andExpect(jsonPath("$.subtotal").value("1500000"));
        var current = body(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, bucho));

        // 同じ月は二度作らない
        mvc.perform(json(post("/api/invoices/generate"), bucho, """
                        {"month":"2026-12","orderIds":["%s"]}""".formatted(order)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$", empty()));

        // 確定は申請 → 経理の承認。稼働時間が未入力なら申請できない
        mvc.perform(json(post("/api/invoices/issue-requests"), bucho, """
                        {"invoiceId":"%s","version":0}""".formatted(id)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.invoiceHoursRequired"));

        // 稼働時間を入れる：SE 160h（範囲内）、PG 182.5h（2.5h × 4,300 = 10,750 超過）
        mvc.perform(json(put("/api/invoices/" + id), bucho, request(current, "160", "182.5")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lines[0].settlementAmount").value("0"))
                .andExpect(jsonPath("$.lines[1].settlementAmount").value("10750"))
                .andExpect(jsonPath("$.subtotal").value("1510750"))
                .andExpect(jsonPath("$.tax").value("151075"))
                .andExpect(jsonPath("$.version").value(1));

        var approvalId = requestIssue(bucho, id, 1);
        mvc.perform(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.approval.id").value(approvalId))
                .andExpect(jsonPath("$.approval.status").value("pending"));
        // 承認中は変更・削除できない
        current = body(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, bucho));
        mvc.perform(json(put("/api/invoices/" + id), bucho, request(current, "160", "182.5")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.invoiceInApproval"));
        mvc.perform(delete("/api/invoices/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.invoiceInApproval"));
        // 申請者は承認できない（受注担当は invoice:issue を持たない）、経理が承認すると確定
        approval(bucho, approvalId, "approve", null).andExpect(status().isForbidden());
        approval(keiri, approvalId, "approve", null).andExpect(status().isOk());
        mvc.perform(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.status").value("issued"))
                .andExpect(jsonPath("$.number").value(number(2)))
                .andExpect(jsonPath("$.issuedByName").value("加藤 由美"))
                .andExpect(jsonPath("$.approval").isEmpty());
        // 確定後は変更・削除できない
        current = body(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, bucho));
        mvc.perform(json(put("/api/invoices/" + id), bucho, request(current, "160", "182.5")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.invoiceNotDraft"));
        mvc.perform(delete("/api/invoices/" + id).param("version", "2").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict());
        // 請求書がある受注は削除できない
        var orderVersion = JsonPath.<Integer>read(
                body(get("/api/orders/" + order).header(HttpHeaders.AUTHORIZATION, bucho)), "$.version");
        mvc.perform(delete("/api/orders/" + order)
                        .param("version", String.valueOf(orderVersion))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.orderHasInvoices"));

        // 取消は理由が必須。取消すと営業担当に通知され、同じ月をもう一度作れる（番号は再利用しない）
        mvc.perform(json(post("/api/invoices/" + id + "/cancel"), keiri, "{\"version\":2,\"reason\":\" \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.reason").exists());
        mvc.perform(json(post("/api/invoices/" + id + "/cancel"), bucho, "{\"version\":2,\"reason\":\"金額誤り\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(json(post("/api/invoices/" + id + "/cancel"), keiri, "{\"version\":2,\"reason\":\"金額誤り\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("cancelled"))
                .andExpect(jsonPath("$.number").value(number(2)))
                .andExpect(jsonPath("$.cancelReason").value("金額誤り"))
                .andExpect(jsonPath("$.cancelledByName").value("加藤 由美"));
        assertThat(cancelNotices()).hasSize(1);
        mvc.perform(json(post("/api/invoices/generate"), bucho, """
                        {"month":"2026-12","orderIds":["%s"]}""".formatted(order)))
                .andExpect(jsonPath("$", hasSize(1)));
    }

    @Test
    void issueRequestReturnResubmitAndWithdraw() throws Exception {
        var keiri = login("keiri", "viewer123");
        var bucho = login("bucho", "viewer123");
        var november = invoice("2026-11", keiri);
        String id = JsonPath.read(november, "$.list[0].id");
        var current = body(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, bucho));
        var saved = body(json(put("/api/invoices/" + id), bucho, request(current, "160", "160")));
        int version = JsonPath.read(saved, "$.version");

        // 同じ請求書は 1 件しか申請できない
        var approvalId = requestIssue(bucho, id, version);
        mvc.perform(json(post("/api/invoices/issue-requests"), bucho, """
                        {"invoiceId":"%s","version":%d}""".formatted(id, version)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.approvalDuplicate"));
        // 一覧にも申請状況が出る（申請は請求書を見られる人なら見られる）
        mvc.perform(get("/api/invoices").param("month", "2026-11").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.list[0].approval.status").value("pending"));
        mvc.perform(get("/api/approvals/" + approvalId).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.request.summary").value("2026-11 株式会社さくらシステムズ 基幹システム保守・開発支援"));

        // 差し戻し → 修正できる → 再申請（最新の内容で）→ 承認で確定
        approval(keiri, approvalId, "return", "PG の時間を確認してください").andExpect(status().isOk());
        current = body(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, bucho));
        mvc.perform(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.approval.status").value("returned"));
        mvc.perform(json(put("/api/invoices/" + id), bucho, request(current, "160", "150")))
                .andExpect(status().isOk());
        var detail = body(get("/api/approvals/" + approvalId).header(HttpHeaders.AUTHORIZATION, bucho));
        int approvalVersion = JsonPath.read(detail, "$.request.version");
        mvc.perform(json(
                        put("/api/invoices/issue-requests/" + approvalId),
                        bucho,
                        "{\"version\":%d}".formatted(approvalVersion)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("pending"));
        approval(keiri, approvalId, "approve", null).andExpect(status().isOk());
        mvc.perform(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.status").value("issued"))
                .andExpect(jsonPath("$.lines[1].workHours").value("150"));
    }

    @Test
    void withdrawnRequestAllowsDeleteAndChangedInvoiceIsNotIssued() throws Exception {
        var keiri = login("keiri", "viewer123");
        var bucho = login("bucho", "viewer123");
        var november = invoice("2026-11", keiri);
        String id = JsonPath.read(november, "$.list[0].id");
        var current = body(get("/api/invoices/" + id).header(HttpHeaders.AUTHORIZATION, bucho));
        var saved = body(json(put("/api/invoices/" + id), bucho, request(current, "160", "160")));
        int version = JsonPath.read(saved, "$.version");

        // 承認中は画面から変更できないが、申請時の版本号と違っていれば承認時に確定しない（念のための検査）
        var approvalId = requestIssue(bucho, id, version);
        jdbc.sql("update invoice set version = version + 1 where id = cast(:id as uuid)")
                .param("id", id)
                .update();
        entityManager.clear();
        approval(keiri, approvalId, "approve", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.approvalTargetChanged"));

        // 取下げると削除できる
        approval(bucho, approvalId, "withdraw", null).andExpect(status().isOk());
        mvc.perform(delete("/api/invoices/" + id)
                        .param("version", String.valueOf(version + 1))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNoContent());
    }

    @Test
    void validationErrorsAreShownOnFields() throws Exception {
        var keiri = login("keiri", "viewer123");
        var order = orderId("基幹システム保守・開発支援", keiri);
        var november = invoice("2026-11", keiri);
        String draftId = JsonPath.read(november, "$.list[0].id");
        String partner = JsonPath.read(november, "$.list[0].partnerId");
        String orderLine = JsonPath.read(november, "$.list[0].lines[0].orderLineId");
        var other = orderId("基幹システム保守（年間）", keiri);
        String lotLine = JsonPath.read(
                body(get("/api/orders/" + other).header(HttpHeaders.AUTHORIZATION, keiri)), "$.lines[0].id");
        var template = """
                {"partnerId":"%s","orderId":"%s","title":"テスト","billingMonth":"%s","invoiceDate":"2026-11-30",
                 "dueDate":%s,"lines":[{"orderLineId":"%s","item":"SE","unit":"month","unitPrice":"800000",
                 "quantity":"1","taxCategory":"standard"}]}""";

        // 11 月分は請求済み（下書きがある）：その明細に表示
        mvc.perform(json(
                        post("/api/invoices"), keiri, template.formatted(partner, order, "2026-11", "null", orderLine)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors['lines[0].orderLineId']").exists());
        // 他の受注の明細
        mvc.perform(json(post("/api/invoices"), keiri, template.formatted(partner, order, "2026-12", "null", lotLine)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['lines[0].orderLineId']").exists());
        // 支払期限が請求日より前
        mvc.perform(json(
                        post("/api/invoices"),
                        keiri,
                        template.formatted(partner, order, "2026-12", "\"2026-11-01\"", orderLine)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.dueDate").exists());
        // 対象月の形式
        mvc.perform(json(
                        post("/api/invoices"), keiri, template.formatted(partner, order, "2026-13", "null", orderLine)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.billingMonth").exists());

        // 受注によらない請求書（式・軽減税率・対象外の混在）：税区分ごとに切り捨て
        var manual = """
                {"partnerId":"%s","title":"手動の請求","billingMonth":"2026-12","invoiceDate":"2026-12-15","lines":[
                 {"item":"保守","unit":"lot","unitPrice":"99999","quantity":"1","taxCategory":"standard"},
                 {"item":"資料","unit":"lot","unitPrice":"1001","quantity":"1","taxCategory":"reduced"},
                 {"item":"立替","unit":"lot","unitPrice":"500","quantity":"1","taxCategory":"exempt"}]}""";
        var created = body(json(post("/api/invoices"), keiri, manual.formatted(partner)));
        String manualId = JsonPath.read(created, "$.id");
        mvc.perform(get("/api/invoices/" + manualId).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.subtotal").value("101500"))
                // 9,999.9 → 9,999、80.08 → 80、0
                .andExpect(jsonPath("$.tax").value("10079"))
                .andExpect(jsonPath("$.taxes", hasSize(3)))
                .andExpect(jsonPath("$.taxes[1].tax").value("80"))
                .andExpect(jsonPath("$.dueDate").value("2027-01-31"));
        // 下書きは削除できる
        mvc.perform(delete("/api/invoices/" + manualId).param("version", "0").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNoContent());
        mvc.perform(delete("/api/invoices/" + draftId).param("version", "0").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/invoices/" + draftId).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNotFound());
    }

    @Test
    void companyProfile() throws Exception {
        var member = login("member", "viewer123");
        mvc.perform(get("/api/company").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("株式会社ソラーク"))
                .andExpect(jsonPath("$.bankAccounts[0].accountNumber").value("1234567"));
        var body = """
                {"name":"株式会社ソラーク","invoiceNumber":"t1234567890123","postalCode":"1000005","bankAccounts":[
                 {"bankName":"三井住友銀行","branchName":"本店営業部","accountType":"checking","accountNumber":"123","accountHolder":"カ）ソラーク"}],
                 "version":%d}""";
        mvc.perform(json(put("/api/company"), member, body.formatted(0))).andExpect(status().isForbidden());
        var keiri = login("keiri", "viewer123");
        mvc.perform(json(put("/api/company"), keiri, body.formatted(0)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.invoiceNumber").value("T1234567890123"))
                .andExpect(jsonPath("$.postalCode").value("100-0005"))
                .andExpect(jsonPath("$.bankAccounts[0].accountNumber").value("0000123"))
                .andExpect(jsonPath("$.version").value(1));
        mvc.perform(json(put("/api/company"), keiri, body.formatted(0))).andExpect(status().isConflict());
    }
}
