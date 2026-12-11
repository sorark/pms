package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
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
 * 発注（参照は事業本部の課長以上・事業推進部・部長以上・経理、登録・編集は受注と同じ人）。発注先は協力会社の取引先、
 * 明細は受注明細と対応させて粗利を見る。
 */
class PurchaseOrderApiTest extends ApiTestSupport {

    /** 今年の番号（演示データは発注 3 件 H{年}-0001〜0003、受注 6 件 J{年}-0001〜0006） */
    private static String number(String prefix, int no) {
        return "%s%d-%04d"
                .formatted(prefix, LocalDate.now(ZoneId.of("Asia/Tokyo")).getYear(), no);
    }

    private String partnerId(String keyword, String token) throws Exception {
        var list =
                body(get("/api/partners/options").param("keyword", keyword).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(list, "$[*].id").getFirst();
    }

    private String orderId(int no, String token) throws Exception {
        var list = body(get("/api/orders").param("keyword", number("J", no)).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(list, "$.list[*].id").getFirst();
    }

    private record Refs(String supplier, String customer, String dept, String owner, String member) {}

    private Refs refs(String token) throws Exception {
        return new Refs(
                partnerId("テックパートナーズ", token),
                partnerId("さくら", token),
                idOf("/api/depts", "SS1", token),
                idOf("/api/employees/options?keyword=E0003", "E0003", token),
                idOf("/api/employees/options?keyword=B0001", "B0001", token));
    }

    private static String purchase(Refs r, String lines, String extra) {
        return """
                {"partnerId":"%s","title":"テスト発注","contractType":"quasi_mandate","status":"draft",
                 "startDate":"2026-04-01","endDate":"2026-09-30",
                 "deptId":"%s","ownerId":"%s","lines":%s%s}""".formatted(r.supplier(), r.dept(), r.owner(), lines, extra);
    }

    private static String line(String item, String extra) {
        return """
                {"item":"%s","unit":"month","unitPrice":"600000","quantity":"6","settlement":"none"%s}""".formatted(item, extra);
    }

    @Test
    void listFiltersAndMarginPerLine() throws Exception {
        var bucho = login("bucho", "viewer123"); // 事業部長：登録・編集・承認
        mvc.perform(get("/api/purchase-orders").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.list[0].number").value(number("H", 3)))
                .andExpect(jsonPath("$.list[0].status").value("draft"))
                .andExpect(jsonPath("$.list[0].salesOrder").doesNotExist())
                .andExpect(jsonPath("$.list[2].number").value(number("H", 1)))
                .andExpect(jsonPath("$.list[2].partner.name").value("株式会社テックパートナーズ"))
                .andExpect(jsonPath("$.list[2].salesOrder.code").value(number("J", 1)))
                .andExpect(jsonPath("$.list[2].amount").value("7200000"))
                .andExpect(jsonPath("$.list[2].lines[0].employee.code").value("B0001"))
                // 受注単価 700,000 − 発注単価 600,000
                .andExpect(jsonPath("$.list[2].lines[0].salesLine.unitPrice").value("700000"))
                .andExpect(jsonPath("$.list[2].lines[0].margin").value("100000"))
                .andExpect(jsonPath("$.list[2].lines[0].marginRate").value("14.3"))
                // 演示データは承認済み（発注日は指定の日）、宛先は主担当、支払条件は発注先から
                .andExpect(jsonPath("$.list[2].status").value("ordered"))
                .andExpect(jsonPath("$.list[2].orderDate").value("2026-03-20"))
                .andExpect(jsonPath("$.list[2].contactName").value("竹内 美穂"))
                .andExpect(jsonPath("$.list[2].closingDay").value(31))
                .andExpect(jsonPath("$.list[2].paymentMonth").value(1))
                .andExpect(jsonPath("$.list[2].paymentWarning").doesNotExist())
                .andExpect(jsonPath("$.list[2].orderedAt").exists())
                .andExpect(jsonPath("$.list[0].orderDate").doesNotExist());

        // 発注先・受注番号・担当者・状態で絞り込み
        mvc.perform(get("/api/purchase-orders").param("keyword", "テック").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.total").value(2));
        mvc.perform(get("/api/purchase-orders")
                        .param("keyword", number("J", 5))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.list[*].title", contains("データ入力支援（オペレーター）")));
        mvc.perform(get("/api/purchase-orders").param("status", "draft").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.list[*].title", contains("社内ナレッジ検索ツールの開発")));
        mvc.perform(get("/api/purchase-orders")
                        .param("salesOrderId", orderId(1, bucho))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.list", hasSize(1)));
        mvc.perform(get("/api/purchase-orders").param("status", "x").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isBadRequest());

        // 経理は参照のみ、一般社員は参照もできない、未ログインは 401
        var keiri = login("keiri", "viewer123");
        mvc.perform(get("/api/purchase-orders").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(3));
        var r = refs(bucho);
        mvc.perform(json(post("/api/purchase-orders"), keiri, purchase(r, "[" + line("PG", "") + "]", "")))
                .andExpect(status().isForbidden());
        var viewer = login("viewer", "viewer123");
        mvc.perform(get("/api/purchase-orders").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/purchase-orders")).andExpect(status().isUnauthorized());
    }

    @Test
    void marginOfSalesOrder() throws Exception {
        var bucho = login("bucho", "viewer123");
        var first = orderId(1, bucho);
        // 受注 18,000,000 − 発注 7,200,000。PG 明細は 8,400,000 − 7,200,000
        mvc.perform(get("/api/purchase-orders/margin")
                        .param("salesOrderId", first)
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.salesAmount").value("18000000"))
                .andExpect(jsonPath("$.purchaseAmount").value("7200000"))
                .andExpect(jsonPath("$.grossProfit").value("10800000"))
                .andExpect(jsonPath("$.grossProfitRate").value("60.0"))
                .andExpect(jsonPath("$.lines", hasSize(2)))
                .andExpect(jsonPath("$.lines[0].purchaseAmount").value("0"))
                .andExpect(jsonPath("$.lines[0].grossProfitRate").value("100.0"))
                .andExpect(jsonPath("$.lines[1].employee.code").value("B0001"))
                .andExpect(jsonPath("$.lines[1].grossProfit").value("1200000"))
                .andExpect(jsonPath("$.lines[1].grossProfitRate").value("14.3"));

        // 取消した発注は粗利に含めない
        var list =
                body(get("/api/purchase-orders").param("salesOrderId", first).header(HttpHeaders.AUTHORIZATION, bucho));
        String id = JsonPath.<List<String>>read(list, "$.list[*].id").getFirst();
        var current = body(get("/api/purchase-orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho));
        var cancelled = current.replace("\"status\":\"ordered\"", "\"status\":\"cancelled\"")
                .replaceAll("\"lines\":\\[\\{\"id\"", "\"lines\":[{\"id\"");
        mvc.perform(json(put("/api/purchase-orders/" + id), bucho, cancelled)).andExpect(status().isOk());
        mvc.perform(get("/api/purchase-orders/margin")
                        .param("salesOrderId", first)
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.purchaseAmount").value("0"));

        // 発注の参照権限がない人は見られない
        mvc.perform(get("/api/purchase-orders/margin")
                        .param("salesOrderId", first)
                        .header(HttpHeaders.AUTHORIZATION, login("viewer", "viewer123")))
                .andExpect(status().isForbidden());
    }

    @Test
    void createUpdateDeleteWithNumberAndSalesLine() throws Exception {
        var bucho = login("bucho", "viewer123");
        var r = refs(bucho);
        var sales = orderId(1, bucho);
        var salesOrder = body(get("/api/orders/" + sales).header(HttpHeaders.AUTHORIZATION, bucho));
        String seLine = JsonPath.read(salesOrder, "$.lines[0].id");

        var created = body(json(
                post("/api/purchase-orders"),
                bucho,
                purchase(
                        r,
                        "[" + line("SE", ",\"employeeId\":\"" + r.member() + "\",\"salesLineId\":\"" + seLine + "\"")
                                + "," + line("PG", ",\"unitPrice\":\"3333\",\"quantity\":\"0.33\"") + "]",
                        ",\"salesOrderId\":\"" + sales + "\",\"note\":\"  \"")));
        String id = JsonPath.read(created, "$.id");
        assertThat(JsonPath.<String>read(created, "$.number")).isEqualTo(number("H", 4));
        // 3,333 × 0.33 = 1,099.89 → 切り捨て 1,099
        assertThat(JsonPath.<String>read(created, "$.amount")).isEqualTo("3601099");
        assertThat(JsonPath.<String>read(created, "$.salesOrder.code")).isEqualTo(number("J", 1));
        // SE：受注単価 800,000 − 600,000 = 200,000（25.0%）
        assertThat(JsonPath.<String>read(created, "$.lines[0].margin")).isEqualTo("200000");
        assertThat(JsonPath.<String>read(created, "$.lines[0].marginRate")).isEqualTo("25.0");
        assertThat(JsonPath.<Object>read(created, "$.lines[1].margin")).isNull();
        assertThat(JsonPath.<Object>read(created, "$.note")).isNull();
        String se = JsonPath.read(created, "$.lines[0].id");

        // 受注を外すと受注明細も選べない
        mvc.perform(json(
                        put("/api/purchase-orders/" + id),
                        bucho,
                        purchase(
                                r,
                                "[" + line("SE", ",\"id\":\"" + se + "\",\"salesLineId\":\"" + seLine + "\"") + "]",
                                ",\"version\":0")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['lines[0].salesLineId']").exists());

        var updated = body(json(
                put("/api/purchase-orders/" + id),
                bucho,
                purchase(
                        r,
                        "[" + line("SE", ",\"id\":\"" + se + "\"") + "]",
                        ",\"version\":0,\"status\":\"cancelled\"")));
        assertThat(JsonPath.<String>read(updated, "$.lines[0].id")).isEqualTo(se);
        assertThat(JsonPath.<String>read(updated, "$.status")).isEqualTo("cancelled");
        assertThat(JsonPath.<Object>read(updated, "$.salesOrderId")).isNull();
        assertThat(JsonPath.<Integer>read(updated, "$.version")).isEqualTo(1);

        // 修改历史
        var history = body(get("/api/system/audit-changes?entityType=purchase&entityId=" + id)
                .header(HttpHeaders.AUTHORIZATION, adminToken()));
        assertThat(JsonPath.<List<String>>read(history, "$[*].changes[*].field"))
                .contains("lines", "salesOrderId", "status");

        // 古い version の更新・削除は 409
        mvc.perform(json(
                        put("/api/purchase-orders/" + id),
                        bucho,
                        purchase(r, "[" + line("SE", "") + "]", ",\"version\":0")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
        mvc.perform(delete("/api/purchase-orders/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/purchase-orders/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/purchase-orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("error.purchaseNotFound"));
    }

    @Test
    void validationErrorsShowUnderFields() throws Exception {
        var bucho = login("bucho", "viewer123");
        var r = refs(bucho);
        var one = "[" + line("SE", "") + "]";
        // 顧客だけの取引先は発注先にできない
        mvc.perform(json(
                        post("/api/purchase-orders"),
                        bucho,
                        purchase(r, one, ",\"partnerId\":\"" + r.customer() + "\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.partnerId").exists());
        // 新建は下書きのみ（発注済みにするのは承認）
        mvc.perform(json(post("/api/purchase-orders"), bucho, purchase(r, one, ",\"status\":\"ordered\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.status").exists())
                .andExpect(jsonPath("$.code").value("error.purchaseNeedsApproval"));
        // 支払条件は三つとも入力か三つとも空
        mvc.perform(json(post("/api/purchase-orders"), bucho, purchase(r, one, ",\"closingDay\":31")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.paymentMonth").exists());
        // 他の取引先の担当者は宛先にできない
        var contacts =
                body(get("/api/partners/" + r.customer() + "/contacts").header(HttpHeaders.AUTHORIZATION, bucho));
        String otherContact = JsonPath.<List<String>>read(contacts, "$[*].id").getFirst();
        mvc.perform(json(
                        post("/api/purchase-orders"),
                        bucho,
                        purchase(r, one, ",\"contactId\":\"" + otherContact + "\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.contactId").exists());
        // 受注にない明細
        mvc.perform(json(
                        post("/api/purchase-orders"),
                        bucho,
                        purchase(
                                r,
                                "[" + line("SE", ",\"salesLineId\":\"" + r.dept() + "\"") + "]",
                                ",\"salesOrderId\":\"" + orderId(1, bucho) + "\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['lines[0].salesLineId']").exists());
        // 必須・明細なし
        mvc.perform(json(post("/api/purchase-orders"), bucho, purchase(r, "[]", ",\"title\":\" \"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.title").exists())
                .andExpect(jsonPath("$.fieldErrors.lines").exists());
    }

    @Test
    void salesOrderWithPurchasesCannotBeDeleted() throws Exception {
        var admin = adminToken();
        var dispatch = body(get("/api/orders/" + orderId(5, admin)).header(HttpHeaders.AUTHORIZATION, admin));
        mvc.perform(delete("/api/orders/" + JsonPath.read(dispatch, "$.id"))
                        .param("version", String.valueOf(JsonPath.<Integer>read(dispatch, "$.version")))
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.orderHasPurchases"));
    }
}
