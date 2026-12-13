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
import org.springframework.http.HttpHeaders;

/**
 * プロジェクト（案件）：参照は全社員、登録・編集は受注を登録できる人。受注は必ずプロジェクトに属する。
 * 演示数据：P{年}-0001 さくらシステムズ 基幹システム（受注 2 件）〜 P{年}-0007 社内 工数管理システム開発（社内、受注なし）。
 */
class ProjectApiTest extends ApiTestSupport {

    private static String number(int no) {
        return "P%d-%04d".formatted(LocalDate.now(ZoneId.of("Asia/Tokyo")).getYear(), no);
    }

    private String projectId(String keyword, String token) throws Exception {
        var list = body(get("/api/projects").param("keyword", keyword).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(list, "$.list[*].id").getFirst();
    }

    private String partnerId(String keyword, String token) throws Exception {
        var list =
                body(get("/api/partners/options").param("keyword", keyword).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(list, "$[*].id").getFirst();
    }

    private String project(String type, String partnerId, String dept, String manager, String extra) {
        return """
                {"name":"テストプロジェクト","type":"%s","status":"active",%s"deptId":"%s","managerId":"%s",
                 "startDate":"2026-04-01"%s}""".formatted(
                        type, partnerId == null ? "" : "\"partnerId\":\"" + partnerId + "\",", dept, manager, extra);
    }

    @Test
    void listFiltersAndOrderCount() throws Exception {
        var member = login("member", "viewer123");
        mvc.perform(get("/api/projects").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(7))
                // 番号の降順
                .andExpect(jsonPath("$.list[0].number").value(number(7)))
                .andExpect(jsonPath("$.list[0].type").value("internal"))
                .andExpect(jsonPath("$.list[0].partner").doesNotExist())
                .andExpect(jsonPath("$.list[0].orderCount").value(0))
                .andExpect(jsonPath("$.list[6].number").value(number(1)))
                .andExpect(jsonPath("$.list[6].orderCount").value(2))
                .andExpect(jsonPath("$.list[6].manager.code").value("E0003"));
        mvc.perform(get("/api/projects")
                        .param("status", "active")
                        .param("type", "ses")
                        .header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.total").value(3));
        // 顧客名でも探せる
        mvc.perform(get("/api/projects").param("keyword", "みらい").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.total").value(2));
        mvc.perform(get("/api/projects").param("status", "x").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isBadRequest());
        // 受注一覧：プロジェクトで絞り込み、所属プロジェクトを返す
        var sakura = projectId("さくら", member);
        mvc.perform(get("/api/orders").param("projectId", sakura).header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.list[0].project.code").value(number(1)))
                .andExpect(jsonPath("$.list[0].project.name").value("さくらシステムズ 基幹システム"));
    }

    @Test
    void createUpdateDeleteWithValidation() throws Exception {
        var bucho = login("bucho", "viewer123");
        var dept = idOf("/api/depts", "SS1", bucho);
        var manager = idOf("/api/employees/options?keyword=E0003", "E0003", bucho);
        var sakura = partnerId("さくら", bucho);

        // 社内以外は顧客が必須、顧客区分のない取引先は不可、期間の前後
        mvc.perform(json(post("/api/projects"), bucho, project("ses", null, dept, manager, "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.partnerId").exists());
        mvc.perform(json(
                        post("/api/projects"), bucho, project("ses", partnerId("テックパートナーズ", bucho), dept, manager, "")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.partnerId").exists());
        mvc.perform(json(
                        post("/api/projects"),
                        bucho,
                        project("ses", sakura, dept, manager, ",\"endDate\":\"2026-03-31\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.endDate").exists());
        mvc.perform(json(post("/api/projects"), bucho, "{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.name").exists())
                .andExpect(jsonPath("$.fieldErrors.type").exists());

        // 社内プロジェクトは顧客を持たない（指定しても空）
        var internal = body(json(post("/api/projects"), bucho, project("internal", sakura, dept, manager, "")));
        assertThat(JsonPath.<String>read(internal, "$.number")).isEqualTo(number(8));
        assertThat((Object) JsonPath.read(internal, "$.partnerId")).isNull();

        var created = body(json(post("/api/projects"), bucho, project("development", sakura, dept, manager, "")));
        String id = JsonPath.read(created, "$.id");
        assertThat(JsonPath.<String>read(created, "$.number")).isEqualTo(number(9));
        assertThat(JsonPath.<String>read(created, "$.partner.name")).isEqualTo("株式会社さくらシステムズ");

        mvc.perform(json(
                        put("/api/projects/" + id),
                        bucho,
                        project("development", sakura, dept, manager, ",\"version\":0")
                                .replace("テストプロジェクト", "変更後")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("変更後"))
                .andExpect(jsonPath("$.version").value(1));
        mvc.perform(json(
                        put("/api/projects/" + id),
                        bucho,
                        project("development", sakura, dept, manager, ",\"version\":0")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));

        // 受注のあるプロジェクトは削除できない、社内にもできない
        var withOrders = projectId(number(1), bucho);
        var p1 = body(get("/api/projects/" + withOrders).header(HttpHeaders.AUTHORIZATION, bucho));
        mvc.perform(delete("/api/projects/" + withOrders)
                        .param("version", String.valueOf(JsonPath.<Integer>read(p1, "$.version")))
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.projectHasOrders"));
        mvc.perform(json(
                        put("/api/projects/" + withOrders),
                        bucho,
                        project(
                                "internal",
                                null,
                                dept,
                                manager,
                                ",\"version\":" + JsonPath.<Integer>read(p1, "$.version"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.type").exists());
        mvc.perform(delete("/api/projects/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/projects/" + id).header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isNotFound());
    }

    @Test
    void ordersMustBelongToACustomerProject() throws Exception {
        var bucho = login("bucho", "viewer123");
        var sakura = partnerId("さくら", bucho);
        var internal = projectId("社内", bucho);
        var toto = projectId("販売管理", bucho);
        var body = """
                {"projectId":"%s","partnerId":"%s","title":"テスト","contractType":"quasi_mandate","status":"prospect",
                 "startDate":"2026-04-01","endDate":"2026-09-30","deptId":"%s","ownerId":"%s",
                 "lines":[{"item":"SE","unit":"month","unitPrice":"800000","quantity":"6","settlement":"none"}]}""";
        var dept = idOf("/api/depts", "SS1", bucho);
        var owner = idOf("/api/employees/options?keyword=E0003", "E0003", bucho);
        // プロジェクトなし
        mvc.perform(json(
                        post("/api/orders"),
                        bucho,
                        body.replace("\"projectId\":\"%s\",", "").formatted(sakura, dept, owner)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.projectId").exists());
        // 社内プロジェクトには登録できない
        mvc.perform(json(post("/api/orders"), bucho, body.formatted(internal, sakura, dept, owner)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.projectId").exists());
        // 顧客はプロジェクトの顧客と同じ（販売管理は東都物産）
        mvc.perform(json(post("/api/orders"), bucho, body.formatted(toto, sakura, dept, owner)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.partnerId").exists());
        mvc.perform(json(post("/api/orders"), bucho, body.formatted(projectId("さくら", bucho), sakura, dept, owner)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.project.code").value(number(1)));
    }

    @Test
    void permissions() throws Exception {
        var member = login("member", "viewer123");
        var bp = login("bp", "viewer123");
        mvc.perform(get("/api/projects").header(HttpHeaders.AUTHORIZATION, bp)).andExpect(status().isForbidden());
        var id = projectId(number(7), member);
        mvc.perform(delete("/api/projects/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/projects")).andExpect(status().isUnauthorized());
    }

    @Test
    void profitByProject() throws Exception {
        var bucho = login("bucho", "viewer123");
        mvc.perform(get("/api/profits")
                        .param("from", "2026-10")
                        .param("to", "2026-10")
                        .param("groupBy", "project")
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.groupBy").value("project"))
                .andExpect(jsonPath("$.rows[0].code").value(number(1)))
                .andExpect(jsonPath("$.rows[0].name").value("さくらシステムズ 基幹システム"));
        // プロジェクトで絞り込み：そのプロジェクトの受注の売上・原価だけ
        var other = projectId("販売管理", bucho);
        mvc.perform(get("/api/profits")
                        .param("from", "2026-10")
                        .param("to", "2026-10")
                        .param("projectId", other)
                        .header(HttpHeaders.AUTHORIZATION, bucho))
                .andExpect(jsonPath("$.totals[0].amounts.sales").value("0"));
    }
}
