package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.time.LocalDate;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.ResultActions;

/**
 * プロジェクトへの関連付け（第 2 段階）：作業時間の社内開発（社内プロジェクト）・提案（顧客のプロジェクト）、経費精算の明細、
 * プロジェクト詳細の実績。演示数据：P{年}-0001 さくら（進行中、受注 J-0001 と J-0002）、P-0002 物流（完了）、P-0005 AI（失注）、
 * P-0007 社内（社内）。田中の 11 月交通費（確認済み）は受注 J-0001 に関連付け
 */
class ProjectLinksApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    private static final String DEC = "2026-12";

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

    private String employeeId(String code) {
        return jdbc.sql("select id::text from employee where code = :c")
                .param("c", code)
                .query(String.class)
                .single();
    }

    private static String entry(String date, String category, String projectId) {
        return """
                {"date":"%s","category":"%s","projectId":%s,"startTime":"09:00","endTime":"18:00","breakMinutes":60}""".formatted(date, category, projectId == null ? "null" : "\"" + projectId + "\"");
    }

    private ResultActions save(String token, String employeeId, String... entries) throws Exception {
        return mvc.perform(json(
                put("/api/work-months/employees/" + employeeId).param("month", DEC),
                token,
                "{\"version\":null,\"entries\":[%s]}".formatted(String.join(",", entries))));
    }

    @Test
    void projectInternalAndProposalWorkNeedTheRightKindOfProject() throws Exception {
        var member = login("member", "viewer123");
        var me = employeeId("E0008");
        var internal = id("project", number('P', 7));
        var sakura = id("project", number('P', 1));
        var completed = id("project", number('P', 2));

        // 選べるプロジェクト：提案中・進行中（完了の P-0002・失注の P-0005 は出ない）
        mvc.perform(get("/api/work-months/mine").param("month", DEC).header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.projects.length()").value(5))
                .andExpect(jsonPath("$.projects[?(@.number=='" + number('P', 7) + "')].internal")
                        .value(true));

        save(member, me, entry("2026-12-01", "internal", null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['entries[0].projectId']").exists());
        // 社内開発に顧客のプロジェクト、提案に社内プロジェクト、完了したプロジェクトは不可
        save(member, me, entry("2026-12-01", "internal", sakura))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['entries[0].projectId']").exists());
        save(member, me, entry("2026-12-01", "proposal", internal))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['entries[0].projectId']").exists());
        save(member, me, entry("2026-12-01", "proposal", completed))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['entries[0].projectId']").exists());
        // プロジェクト作業も顧客のプロジェクトだけ（受注明細は選ばない）
        save(member, me, entry("2026-12-01", "project", null))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['entries[0].projectId']").exists());
        save(member, me, entry("2026-12-01", "project", internal))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['entries[0].projectId']").exists());

        // 待機などはプロジェクトを持たない（送っても保存しない）
        save(
                        member,
                        me,
                        entry("2026-12-01", "internal", internal),
                        entry("2026-12-02", "proposal", sakura),
                        entry("2026-12-03", "standby", internal),
                        entry("2026-12-04", "project", sakura))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.entries[0].projectNumber").value(number('P', 7)))
                .andExpect(jsonPath("$.entries[1].projectName").value("さくらシステムズ 基幹システム"))
                .andExpect(jsonPath("$.entries[2].projectId").doesNotExist())
                .andExpect(jsonPath("$.entries[3].category").value("project"))
                .andExpect(jsonPath("$.entries[3].projectName").value("さくらシステムズ 基幹システム"));
        // 作業時間一覧：プロジェクト別の時間（時間の多い順、提案とプロジェクト作業は同じプロジェクトで合計）
        mvc.perform(get("/api/work-months")
                        .param("month", DEC)
                        .param("keyword", "E0008")
                        .header(HttpHeaders.AUTHORIZATION, login("bucho", "viewer123")))
                .andExpect(jsonPath("$.list[0].projects.length()").value(2))
                .andExpect(jsonPath("$.list[0].projects[0].name").value("さくらシステムズ 基幹システム"))
                .andExpect(jsonPath("$.list[0].projects[0].hours").value("16.00"))
                .andExpect(jsonPath("$.list[0].projects[1].number").value(number('P', 7)))
                .andExpect(jsonPath("$.list[0].projects[1].hours").value("8.00"));
        // プロジェクト作業の時間はプロジェクトの実績に入る
        mvc.perform(get("/api/projects/" + sakura + "/actuals")
                        .header(HttpHeaders.AUTHORIZATION, login("bucho", "viewer123")))
                .andExpect(jsonPath("$.work[?(@.employeeCode=='E0008' && @.category=='project')]")
                        .exists());

        // プロジェクトの実績：作業時間は作業時間の参照・承認権限のある人だけ（一般社員には null）
        var bucho = login("bucho", "viewer123");
        mvc.perform(get("/api/projects/" + internal + "/actuals").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.work[0].employeeCode").value("E0008"))
                .andExpect(jsonPath("$.work[0].category").value("internal"))
                .andExpect(jsonPath("$.work[0].approved").value(false))
                .andExpect(jsonPath("$.pendingHours").value("8.00"))
                .andExpect(jsonPath("$.approvedHours").value("0.00"));
        mvc.perform(get("/api/projects/" + internal + "/actuals").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.work").doesNotExist())
                .andExpect(jsonPath("$.expenses").doesNotExist());

        // 作業時間で使われているプロジェクトは削除できない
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
    void expenseLinesTakeTheOrderProjectOrAChosenProject() throws Exception {
        var member = login("member", "viewer123");
        var order = id("sales_order", number('J', 1));
        var internal = id("project", number('P', 7));
        var other = id("project", number('P', 6));
        var line = """
                {"expenseDate":"2026-12-10","category":"meeting","description":"移動","payee":null,"amount":"500","note":null,
                 "orderId":%s,"projectId":%s}""";
        var claim = "{\"version\":null,\"title\":\"テスト\",\"note\":null,\"lines\":[%s],\"files\":[]}";
        // 受注のプロジェクトと異なる
        mvc.perform(json(
                        post("/api/expenses"),
                        member,
                        claim.formatted(line.formatted("\"" + order + "\"", "\"" + other + "\""))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['lines[0].projectId']").exists());
        // 受注を選ぶとそのプロジェクト、受注なしで社内プロジェクトも指定できる
        mvc.perform(json(
                        post("/api/expenses"),
                        member,
                        claim.formatted(line.formatted("\"" + order + "\"", "null") + ","
                                + line.formatted("null", "\"" + internal + "\""))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.lines[0].projectNumber").value(number('P', 1)))
                .andExpect(jsonPath("$.lines[1].projectNumber").value(number('P', 7)))
                .andExpect(jsonPath("$.lines[1].orderId").doesNotExist());

        // プロジェクトの実績：承認済み以降の経費だけ（演示の田中の交通費 1,100 + 420、今の申請は未申請なので入らない）
        var keiri = login("keiri", "viewer123");
        mvc.perform(get("/api/projects/" + id("project", number('P', 1)) + "/actuals")
                        .header(HttpHeaders.AUTHORIZATION, keiri))
                .andExpect(jsonPath("$.expenses.length()").value(2))
                .andExpect(jsonPath("$.expenses[*].status", everyItem(is("confirmed"))))
                .andExpect(jsonPath("$.expenseTotals[0].amount").value("1520"));
        assertThat(JsonPath.<Object>read(
                        body(get("/api/projects/" + internal + "/actuals").header(HttpHeaders.AUTHORIZATION, keiri)),
                        "$.expenses.length()"))
                .isEqualTo(0);
    }

    @Test
    void expensesLinkedOnlyToAProjectCountInMonthlyProfit() throws Exception {
        var member = login("member", "viewer123");
        var keiri = login("keiri", "viewer123");
        var bucho = login("bucho", "viewer123");
        var internal = id("project", number('P', 7));
        var created = body(json(post("/api/expenses"), member, """
                {"version":null,"title":"社内勉強会","note":null,"files":[],"lines":[{"expenseDate":"2026-12-10",
                 "category":"meeting","description":"会場","payee":null,"amount":"500","note":null,
                 "orderId":null,"projectId":"%s"}]}""".formatted(internal)));
        String id = JsonPath.read(created, "$.id");
        var request = body(json(post("/api/expenses/" + id + "/approval"), member, "{\"version\":0}"));
        approval(bucho, JsonPath.read(request, "$.id"), "approve", null).andExpect(status().isOk());
        var approved = body(get("/api/expenses/" + id).header(HttpHeaders.AUTHORIZATION, keiri));
        mvc.perform(json(post("/api/expenses/" + id + "/confirm"), keiri, "{\"version\":%d}".formatted((int)
                                JsonPath.read(approved, "$.version"))))
                .andExpect(status().isOk());

        // 受注を経由しない経費もプロジェクト別の粗利の原価に入る（部署はプロジェクトの部署）
        mvc.perform(get("/api/profits")
                        .param("from", "2026-12")
                        .param("to", "2026-12")
                        .param("groupBy", "project")
                        .param("projectId", internal)
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rows.length()").value(1))
                .andExpect(jsonPath("$.rows[0].id").value(internal))
                .andExpect(jsonPath("$.rows[0].amounts.cost").value("500"));
        // 受注別では「受注なし」
        mvc.perform(get("/api/profits")
                        .param("from", "2026-12")
                        .param("to", "2026-12")
                        .param("groupBy", "order")
                        .param("projectId", internal)
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.rows.length()").value(1))
                .andExpect(jsonPath("$.rows[0].id").doesNotExist())
                .andExpect(jsonPath("$.rows[0].amounts.cost").value("500"));
    }
}
