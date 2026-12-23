package com.sorark.pms.expense;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import java.nio.charset.Charset;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.ResultActions;

/**
 * 経費精算：本人の入力・申請、承認（部長）、経理の確認・差し戻し、支払・全銀データ、受注の関連付け、閲覧範囲と権限。
 * 演示数据：田中（viewer）の 11 月の旅費交通費は確認済み（受注 J2026-0001 に関連付け）、佐藤（hr）の 12 月の旅費交通費（大阪出張）は承認済み（経理の確認待ち）、中村（member）の書籍は未申請。
 */
class ExpenseApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private static String line(String date, String category, String description, String amount) {
        return """
                {"expenseDate":"%s","category":"%s","description":"%s","payee":null,"amount":"%s","note":null}""".formatted(date, category, description, amount);
    }

    private static String claim(Object version, String title, String... lines) {
        return "{\"version\":%s,\"title\":\"%s\",\"note\":null,\"lines\":[%s],\"files\":[]}"
                .formatted(version, title, String.join(",", lines));
    }

    private ResultActions create(String token, String body) throws Exception {
        return mvc.perform(json(post("/api/expenses"), token, body));
    }

    private String idOfTitle(String title) {
        return jdbc.sql("select id from expense_claim where title = :t and deleted_at is null")
                .param("t", title)
                .query(String.class)
                .single();
    }

    private List<String> notified(String type) {
        return jdbc.sql("""
                        select u.username from sys.notification n join sys.app_user u on u.id = n.user_id
                        where n.type = :type order by u.username""").param("type", type).query(String.class).list();
    }

    @Test
    void anEmployeeClaimsTheBossApprovesAndAccountingConfirms() throws Exception {
        var member = login("member", "viewer123");
        var body = body(json(
                post("/api/expenses"),
                member,
                claim(
                        "null",
                        "客先打ち合わせ",
                        line("2026-12-10", "meeting", "打ち合わせ時の飲食", "2200"),
                        line("2026-12-09", "meeting", "渋谷 → 目黒（往復）", "360"))));
        String id = JsonPath.read(body, "$.id");
        assertThat((String) JsonPath.read(body, "$.number")).matches("K\\d{4}-\\d{4}");
        assertThat((String) JsonPath.read(body, "$.totalAmount")).isEqualTo("2560");
        assertThat((String) JsonPath.read(body, "$.status")).isEqualTo("open");
        assertThat((Boolean) JsonPath.read(body, "$.editable")).isTrue();
        // 明細は利用日の順
        assertThat((String) JsonPath.read(body, "$.lines[0].expenseDate")).isEqualTo("2026-12-09");
        assertThat((String) JsonPath.read(body, "$.firstDate")).isEqualTo("2026-12-09");
        assertThat((String) JsonPath.read(body, "$.employeeCode")).isEqualTo("E0008");

        // 申請 → 承認中は変更できない
        var approval = body(json(post("/api/expenses/" + id + "/approval"), member, "{\"version\":0}"));
        String approvalId = JsonPath.read(approval, "$.id");
        mvc.perform(get("/api/expenses/" + id).header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.status").value("pending"))
                .andExpect(jsonPath("$.editable").value(false));
        mvc.perform(json(put("/api/expenses/" + id), member, claim(0, "x", line("2026-12-10", "other", "x", "1"))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.expensePending"));

        // 部長が承認 → 承認済み、経理に確認の依頼
        approval(login("bucho", "viewer123"), approvalId, "approve", null).andExpect(status().isOk());
        assertThat(notified("expense.approved")).contains("keiri");
        var keiri = login("keiri", "viewer123");
        var approved = body(get("/api/expenses/" + id).header(HttpHeaders.AUTHORIZATION, keiri));
        assertThat((String) JsonPath.read(approved, "$.status")).isEqualTo("approved");
        assertThat((Boolean) JsonPath.read(approved, "$.confirmable")).isTrue();
        assertThat((String) JsonPath.read(approved, "$.approvedByName")).isEqualTo("鈴木 一郎");
        int version = JsonPath.read(approved, "$.version");

        // 経理が差し戻し（理由必須）→ 本人に通知、入力中に戻る
        mvc.perform(json(post("/api/expenses/" + id + "/return"), keiri, "{\"version\":%d}".formatted(version)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.reason").exists());
        mvc.perform(json(
                        post("/api/expenses/" + id + "/return"),
                        keiri,
                        "{\"version\":%d,\"reason\":\"領収書の金額と違います\"}".formatted(version)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("open"));
        assertThat(notified("expense.returned")).containsExactly("member");

        // 本人が修正して再申請 → 承認 → 経理が確認（確認後は変更できない）
        var reopened = body(get("/api/expenses/" + id).header(HttpHeaders.AUTHORIZATION, member));
        int v2 = JsonPath.read(reopened, "$.version");
        mvc.perform(json(
                        put("/api/expenses/" + id),
                        member,
                        claim(v2, "客先打ち合わせ", line("2026-12-10", "meeting", "打ち合わせ時の飲食", "2000"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalAmount").value("2000"));
        var second =
                body(json(post("/api/expenses/" + id + "/approval"), member, "{\"version\":%d}".formatted(v2 + 1)));
        approval(login("bucho", "viewer123"), JsonPath.read(second, "$.id"), "approve", null)
                .andExpect(status().isOk());
        var toConfirm = body(get("/api/expenses/" + id).header(HttpHeaders.AUTHORIZATION, keiri));
        mvc.perform(json(post("/api/expenses/" + id + "/confirm"), keiri, "{\"version\":%d}".formatted((int)
                                JsonPath.read(toConfirm, "$.version"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("confirmed"))
                .andExpect(jsonPath("$.confirmedByName").value("加藤 由美"))
                .andExpect(jsonPath("$.confirmable").value(false));
        var confirmed = body(get("/api/expenses/" + id).header(HttpHeaders.AUTHORIZATION, member));
        mvc.perform(delete("/api/expenses/" + id)
                        .param("version", String.valueOf((int) JsonPath.read(confirmed, "$.version")))
                        .header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.expenseNotOpen"));
    }

    @Test
    void validationAndOwnDraftsCanBeDeleted() throws Exception {
        var member = login("member", "viewer123");
        create(member, claim("null", "x"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.lines").exists());
        create(member, claim("null", "", line("2026-12-01", "other", "", "0")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.title").exists())
                .andExpect(jsonPath("$['fieldErrors']['lines[0].description']").exists())
                .andExpect(jsonPath("$['fieldErrors']['lines[0].amount']").exists());
        // 円に小数はない：その行の金額の下に表示
        create(member, claim("null", "x", line("2026-12-01", "other", "x", "100.5")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$['fieldErrors']['lines[0].amount']").exists());

        // BP（取引先の要員）は申請できない
        create(login("bp", "viewer123"), claim("null", "x", line("2026-12-01", "other", "x", "100")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.expenseNotEligible"));

        // 下書きの削除（古い version は 409）
        var id = idOfTitle("技術書の購入");
        mvc.perform(delete("/api/expenses/" + id).param("version", "9").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/expenses/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/expenses/" + id).header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isNotFound());
    }

    @Test
    void employeesSeeOnlyTheirOwnClaims() throws Exception {
        // 一般社員：自分の分だけ、他人の申請は見られない・変更できない
        var member = login("member", "viewer123");
        mvc.perform(get("/api/expenses").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].title").value("技術書の購入"));
        var trip = idOfTitle("旅費交通費 2026-12");
        mvc.perform(get("/api/expenses/" + trip).header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        mvc.perform(json(post("/api/expenses/" + trip + "/confirm"), member, "{\"version\":1}"))
                .andExpect(status().isForbidden());

        // 経理：全員の分、状態で絞り込み。mine=true で自分の分だけ
        var keiri = login("keiri", "viewer123");
        mvc.perform(get("/api/expenses").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(3));
        mvc.perform(get("/api/expenses").param("status", "approved").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].confirmable").value(true));
        mvc.perform(get("/api/expenses").param("status", "open").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(1));
        mvc.perform(get("/api/expenses").param("status", "pending").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/expenses").param("mine", "true").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/expenses").param("status", "nope").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isBadRequest());
        // 他人の申請は修正できない（経理でも）
        mvc.perform(json(put("/api/expenses/" + trip), keiri, claim(1, "x", line("2026-12-01", "other", "x", "1"))))
                .andExpect(status().isForbidden());
        // 本人は申請できない承認（自分の申請）を承認できない：框架の規則。未ログインは 401
        mvc.perform(get("/api/expenses")).andExpect(status().isUnauthorized());
    }

    @Test
    void accountingPaysConfirmedClaimsAndExportsZengin() throws Exception {
        var keiri = login("keiri", "viewer123");
        var transport = idOfTitle("旅費交通費 2026-11");
        mvc.perform(get("/api/expenses/" + transport).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.status").value("confirmed"))
                .andExpect(jsonPath("$.travelLines[0].orderNumber").value("J2026-0001"))
                .andExpect(jsonPath("$.travelLines[0].orderTitle").value("基幹システム保守・開発支援"))
                .andExpect(jsonPath("$.paidOn").doesNotExist());
        var trip = idOfTitle("旅費交通費 2026-12");

        // 経理確認済み以外は支払を登録できない
        mvc.perform(json(
                        post("/api/expenses/pay"),
                        keiri,
                        "{\"ids\":[\"%s\",\"%s\"],\"paidOn\":\"2026-12-25\"}".formatted(transport, trip)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.expenseNotConfirmed"));
        mvc.perform(json(post("/api/expenses/pay"), keiri, "{\"ids\":[],\"paidOn\":null}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.ids").exists())
                .andExpect(jsonPath("$.fieldErrors.paidOn").exists());
        // 部長は支払を登録できない（expense:pay がない）
        mvc.perform(json(
                        post("/api/expenses/pay"),
                        login("bucho", "viewer123"),
                        "{\"ids\":[\"%s\"],\"paidOn\":\"2026-12-25\"}".formatted(transport)))
                .andExpect(status().isForbidden());

        mvc.perform(json(
                        post("/api/expenses/pay"),
                        keiri,
                        "{\"ids\":[\"%s\"],\"paidOn\":\"2026-12-25\"}".formatted(transport)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(1));
        assertThat(notified("expense.paid")).containsExactly("viewer");
        mvc.perform(get("/api/expenses")
                        .param("status", "paid")
                        .param("paidOn", "2026-12-25")
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].paidOn").value("2026-12-25"))
                .andExpect(jsonPath("$.list[0].paidByName").value("加藤 由美"));

        // 全銀データ：社員の振込口座へ 1,520 円（ヘッダー・データ・トレーラー・エンド）
        var response = mvc.perform(
                        get("/api/expenses/zengin").param("ids", transport).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse();
        assertThat(response.getHeader(HttpHeaders.CONTENT_DISPOSITION)).contains("zengin-20261225.txt");
        var lines = new String(response.getContentAsByteArray(), Charset.forName("Shift_JIS")).split("\r\n");
        assertThat(lines).hasSize(4).allSatisfy(l -> assertThat(l).hasSize(120));
        assertThat(lines[0].substring(54, 58)).isEqualTo("1225");
        assertThat(lines[1].substring(80, 91)).isEqualTo("0000001520" + "0");
        assertThat(lines[2]).startsWith("8000001000000001520");
        // 支払済みでない経費は出力できない。口座を見られない人（部長）は出力できない
        mvc.perform(get("/api/expenses/zengin").param("ids", trip).header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.expenseNotPaid"));
        mvc.perform(get("/api/expenses/zengin")
                        .param("ids", transport)
                        .header(HttpHeaders.AUTHORIZATION, login("bucho", "viewer123")))
                .andExpect(status().isForbidden());

        // 支払の取消：経理確認済みに戻る
        var paid = body(get("/api/expenses/" + transport).header(HttpHeaders.AUTHORIZATION, keiri));
        mvc.perform(json(
                        post("/api/expenses/" + transport + "/cancel-payment"),
                        keiri,
                        "{\"version\":%d}".formatted((int) JsonPath.read(paid, "$.version"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("confirmed"))
                .andExpect(jsonPath("$.paidOn").doesNotExist());
        assertThat(notified("expense.paymentCancelled")).containsExactly("viewer");
    }

    @Test
    void linesCanBeLinkedToOrders() throws Exception {
        var member = login("member", "viewer123");
        var order = jdbc.sql("select id from sales_order where number = 'J2026-0001'")
                .query(String.class)
                .single();
        var linked = line("2026-12-10", "meeting", "客先訪問", "500")
                .replace("\"note\":null", "\"note\":null,\"orderId\":\"%s\"".formatted(order));
        create(member, claim("null", "訪問交通費", linked))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.lines[0].orderId").value(order))
                .andExpect(jsonPath("$.lines[0].orderNumber").value("J2026-0001"));
        var missing = line("2026-12-10", "meeting", "x", "500")
                .replace("\"note\":null", "\"note\":null,\"orderId\":\"00000000-0000-0000-0000-000000000000\"");
        create(member, claim("null", "x", missing))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$['fieldErrors']['lines[0].orderId']").exists());

        // 経費の明細に関連付けられた受注は削除できない
        var bucho = login("bucho", "viewer123");
        var free = jdbc.sql("""
                        select id from sales_order so where deleted_at is null
                          and not exists (select 1 from invoice i where i.order_id = so.id)
                          and not exists (select 1 from purchase_order p where p.sales_order_id = so.id)
                        order by number limit 1""").query(String.class).single();
        var withFree = line("2026-12-11", "meeting", "打ち合わせ", "800")
                .replace("\"note\":null", "\"note\":null,\"orderId\":\"%s\"".formatted(free));
        create(member, claim("null", "打ち合わせ", withFree)).andExpect(status().isCreated());
        var version = jdbc.sql("select version from sales_order where id = cast(:id as uuid)")
                .param("id", free)
                .query(Long.class)
                .single();
        mvc.perform(delete("/api/orders/" + free)
                        .param("version", String.valueOf(version))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.orderHasExpenses"));
    }
}
