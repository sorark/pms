package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 発注とプロジェクト：受注があれば受注のプロジェクト、受注のない発注も（社内を含む）プロジェクトに付けられる。
 * プロジェクトの予算実績の原価は発注のプロジェクトで集計する。
 */
class PurchaseProjectApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private static String number(char prefix, int no) {
        return "%c%d-%04d"
                .formatted(prefix, LocalDate.now(ZoneId.of("Asia/Tokyo")).getYear(), no);
    }

    private String id(String table, String number) {
        return jdbc.sql("select id::text from " + table + " where number = :n")
                .param("n", number)
                .query(String.class)
                .single();
    }

    private String purchase(String token, String extra) throws Exception {
        var supplier = JsonPath.<List<String>>read(
                        body(get("/api/partners/options")
                                .param("keyword", "テックパートナーズ")
                                .header(HttpHeaders.AUTHORIZATION, token)),
                        "$[*].id")
                .getFirst();
        return """
                {"partnerId":"%s","title":"テスト発注","contractType":"quasi_mandate","status":"draft",
                 "startDate":"2026-04-01","endDate":"2026-09-30","deptId":"%s","ownerId":"%s",
                 "lines":[{"item":"開発支援","unit":"month","unitPrice":"500000","quantity":"1","settlement":"none"}]%s}""".formatted(
                        supplier,
                        idOf("/api/depts", "SS1", token),
                        idOf("/api/employees/options?keyword=E0003", "E0003", token),
                        extra);
    }

    @Test
    void purchaseTakesTheOrderProjectOrAChosenProject() throws Exception {
        var bucho = login("bucho", "viewer123");
        var order = id("sales_order", number('J', 1));
        var orderProject = jdbc.sql("select project_id::text from sales_order where id = :id::uuid")
                .param("id", order)
                .query(String.class)
                .single();
        var internal = id("project", number('P', 7));

        // 既存の発注は受注のプロジェクト（マイグレーションで補完）
        mvc.perform(get("/api/purchase-orders")
                        .param("keyword", number('H', 1))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.list[0].projectId").value(orderProject))
                .andExpect(jsonPath("$.list[0].project.code").exists());

        // 受注を指定：プロジェクトは受注のもの。違うプロジェクトは 400
        mvc.perform(json(
                        post("/api/purchase-orders"),
                        bucho,
                        purchase(bucho, ",\"salesOrderId\":\"%s\",\"projectId\":\"%s\"".formatted(order, internal))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.projectId").value("与所选受注的项目不同"));
        var withOrder = body(json(
                post("/api/purchase-orders"), bucho, purchase(bucho, ",\"salesOrderId\":\"%s\"".formatted(order))));
        assertThat(JsonPath.<String>read(withOrder, "$.projectId")).isEqualTo(orderProject);

        // 受注なし：社内プロジェクトにも付けられる。存在しないプロジェクトは 400
        mvc.perform(json(
                        post("/api/purchase-orders"),
                        bucho,
                        purchase(bucho, ",\"projectId\":\"00000000-0000-0000-0000-000000000000\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.projectId").exists());
        var internalPurchase = body(json(
                post("/api/purchase-orders"), bucho, purchase(bucho, ",\"projectId\":\"%s\"".formatted(internal))));
        assertThat(JsonPath.<String>read(internalPurchase, "$.project.code")).isEqualTo(number('P', 7));

        // 一覧はプロジェクトで絞り込める
        mvc.perform(get("/api/purchase-orders").param("projectId", internal).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].id").value(JsonPath.<String>read(internalPurchase, "$.id")));

        // 発注が付いているプロジェクトは削除できない
        var version = jdbc.sql("select version from project where id = :id::uuid")
                .param("id", internal)
                .query(Long.class)
                .single();
        mvc.perform(delete("/api/projects/" + internal)
                        .param("version", String.valueOf(version))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.projectInUse"));
    }

    @Test
    void purchasesFollowWhenTheOrderMovesToAnotherProject() throws Exception {
        var bucho = login("bucho", "viewer123");
        var order = id("sales_order", number('J', 1));
        var current = body(get("/api/orders/" + order).header(HttpHeaders.AUTHORIZATION, bucho));
        String partner = JsonPath.read(current, "$.partnerId");
        var project = body(json(post("/api/projects"), bucho, """
                {"name":"移動先","type":"ses","status":"active","partnerId":"%s","deptId":"%s","managerId":"%s",
                 "startDate":"2026-04-01"}""".formatted(
                        partner,
                        idOf("/api/depts", "SS1", bucho),
                        idOf("/api/employees/options?keyword=E0003", "E0003", bucho))));
        String moved = JsonPath.read(project, "$.id");

        var request = JsonPath.parse(current).set("$.projectId", moved).jsonString();
        mvc.perform(json(put("/api/orders/" + order), bucho, request)).andExpect(status().isOk());

        // 受注の発注（演示データの H-0001）は新しいプロジェクトに移る
        mvc.perform(get("/api/purchase-orders")
                        .param("keyword", number('H', 1))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.list[0].projectId").value(moved));
    }

    @Test
    void projectBudgetCountsBillsOfPurchasesLinkedOnlyToTheProject() throws Exception {
        var bucho = login("bucho", "viewer123");
        var internal = id("project", number('P', 7));
        var created = body(json(
                post("/api/purchase-orders"), bucho, purchase(bucho, ",\"projectId\":\"%s\"".formatted(internal))));
        String purchaseId = JsonPath.read(created, "$.id");
        // 仕入の確定までの承認・登録は省略し、確定した仕入を直接置く（集計だけを見る）
        jdbc.sql("""
                        insert into supplier_bill (number, purchase_order_id, partner_id, billing_month, bill_date,
                            due_date, status, currency, tax_rounding, subtotal, tax, total)
                        select 'B-TEST', po.id, po.partner_id, date '2026-06-01', date '2026-06-30',
                            date '2026-07-31', 'CONFIRMED', po.currency, 'DOWN', 500000, 50000, 550000
                        from purchase_order po where po.id = :id::uuid""").param("id", purchaseId).update();
        mvc.perform(get("/api/projects/" + internal + "/budget").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.actual.purchaseCost").value("500000"));
    }
}
