package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/** 受注（参照は全社員、登録・編集は事業本部の課長以上と事業推進部）。金額は税抜、明細の単価 × 数量を切り捨てて合計。 */
class OrderApiTest extends ApiTestSupport {

    /**
     * 演示データの n 件目の受注番号。番号の年は受注日の年なので、3 件目（物流システム改修、受注日 2025-09-20）だけ J2025-0001、
     * ほかは J2026 の連番
     */
    private static String number(int no) {
        return DemoNumbers.order(no);
    }

    private String partnerId(String keyword, String token) throws Exception {
        var list =
                body(get("/api/partners/options").param("keyword", keyword).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(list, "$[*].id").getFirst();
    }

    private record Refs(String customer, String supplier, String dept, String owner, String member, String project) {}

    private Refs refs(String token) throws Exception {
        return new Refs(
                partnerId("さくら", token),
                partnerId("テックパートナーズ", token),
                idOf("/api/depts", "SS1", token),
                idOf("/api/employees/options?keyword=E0003", "E0003", token),
                idOf("/api/employees/options?keyword=B0001", "B0001", token),
                // さくらシステムズのプロジェクト（演示数据の最初のプロジェクト）
                JsonPath.<List<String>>read(
                                body(get("/api/projects")
                                        .param("keyword", "さくら")
                                        .header(HttpHeaders.AUTHORIZATION, adminToken())),
                                "$.list[*].id")
                        .getFirst());
    }

    /** 受注の JSON。lines は明細の JSON 配列、extra は追加・上書きする項目 */
    private static String order(Refs r, String lines, String extra) {
        return """
                {"projectId":"%s","partnerId":"%s","title":"テスト案件","contractType":"quasi_mandate","status":"ordered",
                 "orderDate":"2026-03-01","startDate":"2026-04-01","endDate":"2026-09-30",
                 "deptId":"%s","ownerId":"%s","lines":%s%s}""".formatted(r.project(), r.customer(), r.dept(), r.owner(), lines, extra);
    }

    private static String line(String item, String extra) {
        return """
                {"item":"%s","unit":"month","unitPrice":"800000","quantity":"6","settlement":"none"%s}""".formatted(item, extra);
    }

    @Test
    void listFiltersSortsAndTotals() throws Exception {
        var viewer = login("viewer", "viewer123"); // 一般社員：参照のみ
        mvc.perform(get("/api/orders").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(7))
                // 既定は番号の降順
                .andExpect(jsonPath("$.list[0].number").value(number(7)))
                .andExpect(jsonPath("$.list[5].number").value(number(1)))
                .andExpect(jsonPath("$.list[5].partner.name").value("株式会社さくらシステムズ"))
                .andExpect(jsonPath("$.list[5].owner.name").value("鈴木 一郎"))
                .andExpect(jsonPath("$.list[5].dept.code").value("SS1"))
                // 800,000 × 12 + 700,000 × 12（税抜）
                .andExpect(jsonPath("$.list[5].amount").value("18000000"))
                .andExpect(jsonPath("$.list[5].lines", hasSize(2)))
                .andExpect(jsonPath("$.list[5].lines[0].employee.code").value("E0005"))
                .andExpect(jsonPath("$.list[5].lines[0].quantity").value("12"))
                .andExpect(jsonPath("$.list[5].lines[0].settlement").value("range"))
                .andExpect(jsonPath("$.list[5].lines[0].lowerHours").value("140"))
                .andExpect(jsonPath("$.list[5].lines[0].excessRate").value("5000"));

        // 顧客（名称・コード）・状態・契約形態・期間で絞り込み
        mvc.perform(get("/api/orders").param("keyword", "さくら").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.total").value(2));
        mvc.perform(get("/api/orders").param("keyword", "t001").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.total").value(2));
        // 営業担当（氏名・コード）でも探せる（AI 筛选里担当者只能通过关键字指定）
        mvc.perform(get("/api/orders").param("keyword", "木村").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.list[*].owner.name", everyItem(is("木村 優子"))));
        mvc.perform(get("/api/orders").param("keyword", number(3)).header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.list[*].title", contains("物流システム改修")));
        mvc.perform(get("/api/orders").param("status", "prospect").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.list[*].title", contains("データ分析基盤構築")));
        mvc.perform(get("/api/orders").param("contractType", "dispatch").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.list[0].lines[0].unit").value("hour"));
        // 2026-04-01 以降に終わる受注（2026-03-31 に終わった改修は含まない）
        mvc.perform(get("/api/orders")
                        .param("from", "2026-04-01")
                        .param("sort", "startDate.asc")
                        .header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.total").value(6));
        mvc.perform(get("/api/orders").param("to", "2026-03-31").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.list[*].title", contains("物流システム改修")));
        mvc.perform(get("/api/orders").param("status", "x").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isBadRequest());

        // 一般社員は登録できない、未ログインは 401
        var r = refs(viewer);
        mvc.perform(json(post("/api/orders"), viewer, order(r, "[" + line("SE", "") + "]", "")))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/orders")).andExpect(status().isUnauthorized());
    }

    @Test
    void createUpdateDeleteWithNumberAmountsAndLineIds() throws Exception {
        var bucho = login("bucho", "viewer123"); // 事業部長
        var r = refs(bucho);
        var created = body(json(
                post("/api/orders"),
                bucho,
                order(
                        r,
                        "[" + line("SE", ",\"employeeId\":\"" + r.member() + "\"") + ","
                                + line("PG", ",\"unitPrice\":\"3333\",\"quantity\":\"0.33\"") + "]",
                        ",\"customerOrderNo\":\" PO-1 \",\"note\":\"  \"")));
        String id = JsonPath.read(created, "$.id");
        assertThat(JsonPath.<String>read(created, "$.number")).isEqualTo(number(8));
        // 3,333 × 0.33 = 1,099.89 → 切り捨て 1,099。合計 4,800,000 + 1,099
        assertThat(JsonPath.<String>read(created, "$.lines[1].amount")).isEqualTo("1099");
        assertThat(JsonPath.<String>read(created, "$.amount")).isEqualTo("4801099");
        assertThat(JsonPath.<String>read(created, "$.customerOrderNo")).isEqualTo("PO-1");
        assertThat(JsonPath.<Object>read(created, "$.note")).isNull();
        assertThat(JsonPath.<String>read(created, "$.currency")).isEqualTo("JPY");
        String se = JsonPath.read(created, "$.lines[0].id");
        String pg = JsonPath.read(created, "$.lines[1].id");

        // 順序を入れ替え、SE をコピー（id なし）：既存の明細 ID は変わらず、コピーは新しい ID
        var lines = "[" + line("PG", ",\"id\":\"" + pg + "\"") + "," + line("SE", ",\"id\":\"" + se + "\"") + ","
                + line("SE（コピー）", "") + "]";
        var updated = body(json(put("/api/orders/" + id), bucho, order(r, lines, ",\"version\":0")));
        assertThat(JsonPath.<List<String>>read(updated, "$.lines[*].id").subList(0, 2))
                .containsExactly(pg, se);
        assertThat(JsonPath.<String>read(updated, "$.lines[2].id")).isNotIn(pg, se);
        assertThat(JsonPath.<Integer>read(updated, "$.version")).isEqualTo(1);
        assertThat(JsonPath.<String>read(updated, "$.amount")).isEqualTo("14400000");
        assertThat(JsonPath.<String>read(updated, "$.number")).isEqualTo(number(8));

        // 修改历史に明細の変更が残る
        var history = body(get("/api/system/audit-changes?entityType=order&entityId=" + id)
                .header(HttpHeaders.AUTHORIZATION, adminToken()));
        assertThat(JsonPath.<List<String>>read(history, "$[*].changes[*].field"))
                .contains("lines", "amount");

        // 古い version は 409（更新・削除とも）
        mvc.perform(json(put("/api/orders/" + id), bucho, order(r, lines, ",\"version\":0")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
        mvc.perform(delete("/api/orders/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/orders/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/orders/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNotFound());
    }

    /** 番号の年は受注日の年（過去の受注を後から登録しても J{受注日の年}-連番）。受注日が未定の見込みは登録日の年 */
    @Test
    void numberYearFollowsTheOrderDate() throws Exception {
        var bucho = login("bucho", "viewer123");
        var r = refs(bucho);
        var one = "[" + line("SE", "") + "]";
        var old = body(json(post("/api/orders"), bucho, order(r, one, ",\"orderDate\":\"2024-05-01\"")));
        assertThat(JsonPath.<String>read(old, "$.number")).isEqualTo("J2024-0001");
        var prospect =
                body(json(post("/api/orders"), bucho, order(r, one, ",\"status\":\"prospect\",\"orderDate\":null")));
        assertThat(JsonPath.<String>read(prospect, "$.number")).isEqualTo(number(8));
    }

    @Test
    void errorsPointToTheFieldOrLine() throws Exception {
        var bucho = login("bucho", "viewer123");
        var r = refs(bucho);
        var one = "[" + line("SE", "") + "]";
        // 顧客の区分がない取引先
        expectFieldError(
                order(r, one, "").replace(r.customer(), r.supplier()), "partnerId", "error.partnerNotCustomer");
        // 受注・完了は受注日が必須
        expectFieldError(order(r, one, ",\"orderDate\":null"), "orderDate", "error.orderDateRequired");
        expectFieldError(order(r, one, ",\"endDate\":\"2026-03-31\""), "endDate", "error.orderEndBeforeStart");
        // 明細の期間は受注期間内
        expectFieldError(
                order(r, "[" + line("SE", ",\"startDate\":\"2026-03-01\"") + "]", ""),
                "lines[0].startDate",
                "error.linePeriodOutside");
        // 精算は人月のみ、上下割は基準時間・単価が必須、上限 > 下限
        expectFieldError(
                order(r, "[" + line("SE", ",\"unit\":\"hour\",\"settlement\":\"range\"") + "]", ""),
                "lines[0].settlement",
                "error.settlementMonthOnly");
        var range =
                ",\"settlement\":\"range\",\"lowerHours\":\"180\",\"excessRate\":\"5000\",\"deductionRate\":\"5000\"";
        expectFieldError(order(r, "[" + line("SE", range) + "]", ""), "lines[0].upperHours", "validation.required");
        expectFieldError(
                order(r, "[" + line("SE", range + ",\"upperHours\":\"140\"") + "]", ""),
                "lines[0].upperHours",
                "error.settlementHours");
        // 円は小数なし（2 行目の単価）
        expectFieldError(
                order(r, "[" + line("SE", "") + "," + line("PG", ",\"unitPrice\":\"100.5\"") + "]", ""),
                "lines[1].unitPrice",
                "error.amountScale");
        // Bean Validation：明細なし、2 行目の品目が空
        mvc.perform(json(post("/api/orders"), bucho, order(r, "[]", "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.lines").exists());
        mvc.perform(json(post("/api/orders"), bucho, order(r, "[" + line("SE", "") + "," + line(" ", "") + "]", "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['lines[1].item']").exists());
        // 見込みなら受注日なしで登録できる
        mvc.perform(json(post("/api/orders"), bucho, order(r, one, ",\"status\":\"prospect\",\"orderDate\":null")))
                .andExpect(status().isCreated());
    }

    @Test
    void partnerWithOrdersCannotBeDeletedOrLoseCustomerType() throws Exception {
        var bucho = login("bucho", "viewer123");
        var id = partnerId("さくら", bucho);
        var partner = body(get("/api/partners/" + id).header(HttpHeaders.AUTHORIZATION, bucho));
        int version = JsonPath.read(partner, "$.version");
        mvc.perform(delete("/api/partners/" + id)
                        .param("version", String.valueOf(version))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.partnerHasOrders"));
        mvc.perform(json(put("/api/partners/" + id), bucho, """
                        {"name":"株式会社さくらシステムズ","nameKana":"サクラシステムズ","customer":false,"supplier":true,
                         "status":"active","version":%d}""".formatted(version)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.customer").exists());
    }

    private void expectFieldError(String body, String field, String code) throws Exception {
        var bucho = login("bucho", "viewer123");
        mvc.perform(json(post("/api/orders"), bucho, body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value(code))
                .andExpect(jsonPath("$.fieldErrors['" + field + "']").exists());
    }
}
