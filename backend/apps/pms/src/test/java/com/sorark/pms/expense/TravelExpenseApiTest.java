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
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 旅費交通費精算：月ごとに 1 件、交通費（往復）・宿泊費・日当（旅費規程）の計算と検査、経費精算と同じ承認・確認・支払、
 * 全銀データで経費精算と社員ごとに合計、旅費規程の権限、経費精算の交通費区分の禁止。
 * 演示数据：旅費規程 2026-01〜（日当 1,000 / 2,000、宿泊上限 10,000）、田中（viewer）の 2026-11 は経理確認済み（1,520）、
 * 佐藤（hr）の 2026-12 は承認済み。
 */
class TravelExpenseApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private static String transport(String date, String from, String to, String fare, boolean roundTrip) {
        return """
                {"lineDate":"%s","type":"transport","transport":"train","fromPlace":"%s","toPlace":"%s",
                 "roundTrip":%s,"amount":"%s","purpose":"客先訪問"}""".formatted(date, from, to, roundTrip, fare);
    }

    private static String line(String date, String type, String amount) {
        return """
                {"lineDate":"%s","type":"%s","amount":%s,"purpose":"出張"}""".formatted(date, type, amount);
    }

    private static String claim(Object version, String month, String... lines) {
        return "{\"version\":%s,\"month\":\"%s\",\"note\":null,\"lines\":[%s],\"files\":[]}"
                .formatted(version, month, String.join(",", lines));
    }

    private String idOfTitle(String title) {
        return jdbc.sql("select id from expense_claim where title = :t and deleted_at is null")
                .param("t", title)
                .query(String.class)
                .single();
    }

    @Test
    void amountsAreCalculatedFromFaresAndTheTravelRules() throws Exception {
        var member = login("member", "viewer123");
        var body = body(json(
                post("/api/expenses/travel"),
                member,
                claim(
                        "null",
                        "2026-12",
                        transport("2026-12-10", "渋谷", "目黒", "180", true),
                        line("2026-12-08", "lodging", "\"12000\""),
                        line("2026-12-08", "per_diem_stay", "null"),
                        line("2026-12-09", "per_diem_day", "\"99999\""))));
        String id = JsonPath.read(body, "$.id");
        assertThat((String) JsonPath.read(body, "$.number")).matches("T\\d{4}-\\d{4}");
        assertThat((String) JsonPath.read(body, "$.kind")).isEqualTo("travel");
        assertThat((String) JsonPath.read(body, "$.month")).isEqualTo("2026-12");
        assertThat((String) JsonPath.read(body, "$.title")).isEqualTo("旅費交通費 2026-12");
        // 往復 180 × 2 = 360、宿泊 12,000（上限 10,000 超え）、日当は規程額（入力額は使わない）
        assertThat((String) JsonPath.read(body, "$.totalAmount")).isEqualTo("15360");
        assertThat((String) JsonPath.read(body, "$.travelLines[0].lineDate")).isEqualTo("2026-12-08");
        assertThat((String) JsonPath.read(body, "$.travelLines[0].type")).isEqualTo("lodging");
        assertThat((Boolean) JsonPath.read(body, "$.travelLines[0].overLimit")).isTrue();
        assertThat((String) JsonPath.read(body, "$.travelLines[1].amount")).isEqualTo("2000");
        assertThat((String) JsonPath.read(body, "$.travelLines[2].amount")).isEqualTo("1000");
        assertThat((String) JsonPath.read(body, "$.travelLines[3].unitAmount")).isEqualTo("180");
        assertThat((String) JsonPath.read(body, "$.travelLines[3].amount")).isEqualTo("360");
        assertThat((Boolean) JsonPath.read(body, "$.travelLines[3].roundTrip")).isTrue();
        assertThat((Integer) JsonPath.read(body, "$.lines.length()")).isZero();

        // 同じ月は 1 件
        mvc.perform(json(
                        post("/api/expenses/travel"),
                        member,
                        claim("null", "2026-12", transport("2026-12-11", "a", "b", "100", false))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.month").exists());
        // 一覧は種類で絞り込める
        mvc.perform(get("/api/expenses")
                        .param("kind", "travel")
                        .param("mine", "true")
                        .header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].id").value(id));
        mvc.perform(get("/api/expenses")
                        .param("kind", "expense")
                        .param("mine", "true")
                        .header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.list[0].kind").value("expense"));

        // 修正：対象月は変えられない、経費精算の API では修正できない
        mvc.perform(json(
                        put("/api/expenses/travel/" + id),
                        member,
                        claim(0, "2027-01", transport("2027-01-05", "a", "b", "100", false))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.month").exists());
        mvc.perform(json(put("/api/expenses/" + id), member, """
                        {"version":0,"title":"x","lines":[{"expenseDate":"2026-12-10","category":"other",
                         "description":"x","amount":"1"}]}""")).andExpect(status().isBadRequest());
        mvc.perform(json(
                        put("/api/expenses/travel/" + id),
                        member,
                        claim(0, "2026-12", transport("2026-12-10", "渋谷", "目黒", "180", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalAmount").value("180"));

        mvc.perform(delete("/api/expenses/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isNoContent());
    }

    @Test
    void linesAreValidated() throws Exception {
        var member = login("member", "viewer123");
        // 交通費は出発・到着・交通手段・運賃が必須
        mvc.perform(json(post("/api/expenses/travel"), member, claim("null", "2026-12", """
                                {"lineDate":"2026-12-10","type":"transport","purpose":"x"}""")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['lines[0].transport']").exists());
        // 対象月外の日付
        mvc.perform(json(
                        post("/api/expenses/travel"),
                        member,
                        claim("null", "2026-12", transport("2026-11-30", "a", "b", "100", false))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['lines[0].lineDate']").exists());
        // 宿泊費は金額が必須
        mvc.perform(json(
                        post("/api/expenses/travel"),
                        member,
                        claim("null", "2026-12", line("2026-12-01", "lodging", "null"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['lines[0].amount']").exists());
        // 日当は 1 日 1 件
        mvc.perform(json(
                        post("/api/expenses/travel"),
                        member,
                        claim(
                                "null",
                                "2026-12",
                                line("2026-12-01", "per_diem_day", "null"),
                                line("2026-12-01", "per_diem_stay", "null"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['lines[1].type']").exists());
        // 規程の適用前（2025 年）の日当は申請できない
        mvc.perform(json(
                        post("/api/expenses/travel"),
                        member,
                        claim("null", "2025-12", line("2025-12-01", "per_diem_day", "null"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['lines[0].type']").exists())
                .andExpect(jsonPath("$.code").value("error.perDiemNotSet"));
        // 経費精算では交通費・宿泊費の区分を使えない
        mvc.perform(json(post("/api/expenses"), member, """
                        {"title":"x","lines":[{"expenseDate":"2026-12-10","category":"transport",
                         "description":"x","amount":"100"}]}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['lines[0].category']").exists());
    }

    @Test
    void travelAndExpenseClaimsArePaidTogether() throws Exception {
        var viewer = login("viewer", "viewer123");
        var keiri = login("keiri", "viewer123");
        // 田中の経費精算（確認まで）
        var expense = body(json(post("/api/expenses"), viewer, """
                {"title":"書籍","lines":[{"expenseDate":"2026-12-10","category":"books",
                 "description":"本","amount":"480"}]}"""));
        String expenseId = JsonPath.read(expense, "$.id");
        var approval = body(json(post("/api/expenses/" + expenseId + "/approval"), viewer, "{\"version\":0}"));
        approval(login("bucho", "viewer123"), JsonPath.read(approval, "$.id"), "approve", null)
                .andExpect(status().isOk());
        var approved = body(get("/api/expenses/" + expenseId).header(HttpHeaders.AUTHORIZATION, keiri));
        mvc.perform(json(post("/api/expenses/" + expenseId + "/confirm"), keiri, "{\"version\":%d}".formatted((int)
                                JsonPath.read(approved, "$.version"))))
                .andExpect(status().isOk());

        // 旅費交通費（演示数据、確認済み 1,520）と合わせて支払 → 全銀データは社員ごとに合計 1 件
        var travelId = idOfTitle("旅費交通費 2026-11");
        mvc.perform(json(
                        post("/api/expenses/pay"),
                        keiri,
                        "{\"ids\":[\"%s\",\"%s\"],\"paidOn\":\"2026-12-25\"}".formatted(travelId, expenseId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.count").value(2));
        var response = mvc.perform(get("/api/expenses/zengin")
                        .param("ids", travelId, expenseId)
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse();
        var lines = new String(response.getContentAsByteArray(), Charset.forName("Shift_JIS")).split("\r\n");
        assertThat(lines).hasSize(4);
        assertThat(lines[1].substring(80, 91)).isEqualTo("0000002000" + "0");
        // 通知のリンクは旅費交通費の画面
        assertThat(jdbc.sql("select link from sys.notification where type = 'expense.paid' order by link")
                        .query(String.class)
                        .list())
                .anyMatch(link -> link.equals("/travel-expenses/" + travelId));
    }

    @Test
    void travelRulesAreMaintainedByAccounting() throws Exception {
        var member = login("member", "viewer123");
        var keiri = login("keiri", "viewer123");
        mvc.perform(get("/api/travel-rules").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].startMonth").value("2026-01"))
                .andExpect(jsonPath("$[0].perDiemStay").value("2000"))
                .andExpect(jsonPath("$[0].currency").value("JPY"));
        var rule = """
                {"startMonth":"2027-04","perDiemDay":"1500","perDiemStay":"3000","lodgingLimit":null,"note":null}""";
        mvc.perform(json(post("/api/travel-rules"), member, rule)).andExpect(status().isForbidden());
        var created = body(json(post("/api/travel-rules"), keiri, rule));
        mvc.perform(json(post("/api/travel-rules"), keiri, rule))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.startMonth").exists());
        mvc.perform(get("/api/travel-rules").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$[0].startMonth").value("2027-04"))
                .andExpect(jsonPath("$[1].endMonth").value("2027-03"));
        // 新しい規程の日当が使われる
        mvc.perform(json(
                        post("/api/expenses/travel"),
                        member,
                        claim("null", "2027-04", line("2027-04-01", "per_diem_day", "null"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.totalAmount").value("1500"));
        String id = JsonPath.read(created, "$.id");
        mvc.perform(delete("/api/travel-rules/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(status().isNoContent());
    }
}
