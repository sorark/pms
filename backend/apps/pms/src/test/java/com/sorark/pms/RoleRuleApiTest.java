package com.sorark.pms;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * 権限ルール（部署 × 役職 × 社員種別 → ロール）。
 * 演示数据：hr = 人事部 部長、keiri = 財務経理部 一般（契約社員）、sysops = 総務部 課長、bucho = システムソリューション事業部 事業部長、
 * member = 第一開発部 一般、viewer = 第一開発部 主任（手動で閲覧者）。
 */
class RoleRuleApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    @Autowired
    EntityManager entityManager;

    private String roleId(String code, String token) throws Exception {
        return idOf("/api/system/roles", code, token);
    }

    @Test
    void demoRulesGiveRolesByDeptPositionAndType() throws Exception {
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, login("hr", "viewer123")))
                .andExpect(jsonPath("$.permissions", hasItem("employee:edit")))
                .andExpect(jsonPath("$.permissions", not(hasItem("employee:bank"))));
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, login("keiri", "viewer123")))
                .andExpect(jsonPath("$.permissions", hasItem("employee:bank")));
        // 一般社員は受注・取引先・プロジェクトの参照と AI 助手の利用のみ
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, login("member", "viewer123")))
                .andExpect(jsonPath(
                        "$.permissions", contains("order:view", "partner:view", "project:view", "system:ai:use")));

        // 用户画面：自动分配的ロールと来源（ルールの条件）
        var admin = adminToken();
        mvc.perform(get("/api/system/users?keyword=hr")
                        .header(HttpHeaders.AUTHORIZATION, admin)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(jsonPath("$.list[0].roleIds", hasSize(0)))
                .andExpect(jsonPath(
                        "$.list[0].autoRoles[*].source",
                        contains("権限ルール：正社員／契約社員", "権限ルール：部長以上", "権限ルール：部長以上", "権限ルール：人事部（下位部署を含む）")));

        // 一覧：条件の文章と対象人数（ログインユーザーが紐付いた在籍中の社員）
        mvc.perform(get("/api/role-rules")
                        .header(HttpHeaders.AUTHORIZATION, login("sysops", "viewer123"))
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(16)))
                .andExpect(jsonPath("$[0].roleName").value("基本利用"))
                .andExpect(jsonPath("$[0].conditionLabel").value("正式员工／合同员工"))
                .andExpect(jsonPath("$[0].employeeTypes", contains("regular", "contract")))
                .andExpect(jsonPath("$[0].memberCount").value(6))
                .andExpect(jsonPath("$[1].conditionLabel").value("部長及以上"))
                .andExpect(jsonPath("$[1].memberCount").value(2));
    }

    @Test
    void transferAndRetirementTakeEffectImmediately() throws Exception {
        var member = login("member", "viewer123");
        // 人事部へ異動 → 次のリクエストから人事担当の権限
        jdbc.sql("update employee set dept_id = (select id from dept where code = 'HR') where code = 'E0008'")
                .update();
        entityManager.clear();
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.permissions", hasItem("employee:edit")));
        // 退職日が過ぎた → ルールのロールはなくなる
        jdbc.sql(
                        "update employee set retire_date = date '2020-01-01', hire_date = date '2019-01-01' where code = 'E0008'")
                .update();
        entityManager.clear();
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, member))
                .andExpect(jsonPath("$.permissions", hasSize(0)));
    }

    @Test
    void crudPreviewAndMembers() throws Exception {
        var sysops = login("sysops", "viewer123");
        var ss = idOf("/api/depts", "SS", sysops);
        var p60 = idOf("/api/positions", "P60", sysops);
        var viewer = roleId("viewer", adminToken());

        // 試算：システムソリューション事業部（下位を含む）の課長以上 → 鈴木（事業部長）
        mvc.perform(json(post("/api/role-rules/preview"), sysops, """
                        {"deptId":"%s","includeChildren":true,"positionId":"%s","positionAndAbove":true}""".formatted(ss, p60)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].code", contains("E0003")))
                .andExpect(jsonPath("$[0].username").value("bucho"));
        // 下位を含まない／正社員のみ
        mvc.perform(json(post("/api/role-rules/preview"), sysops, """
                        {"deptId":"%s","includeChildren":true,"positionAndAbove":false,"employeeTypes":["regular"]}""".formatted(ss)))
                .andExpect(jsonPath("$[*].code", contains("E0003", "E0005", "E0008")));

        // 条件なし・内置ロールはエラー
        mvc.perform(json(
                        post("/api/role-rules"),
                        sysops,
                        "{\"includeChildren\":true,\"positionAndAbove\":false,\"roleId\":\"%s\"}".formatted(viewer)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.roleRuleEmpty"));
        mvc.perform(json(
                        post("/api/role-rules"),
                        sysops,
                        "{\"deptId\":\"%s\",\"includeChildren\":true,\"positionAndAbove\":false,\"roleId\":\"%s\"}"
                                .formatted(ss, roleId("admin", adminToken()))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.roleId").exists());

        var created = body(json(post("/api/role-rules"), sysops, """
                {"deptId":"%s","includeChildren":true,"positionId":"%s","positionAndAbove":true,"roleId":"%s","note":" 事業部の管理職 "}""".formatted(ss, p60, viewer)));
        String id = JsonPath.read(created, "$.id");
        org.assertj.core.api.Assertions.assertThat(JsonPath.<Integer>read(created, "$.memberCount"))
                .isEqualTo(1);
        org.assertj.core.api.Assertions.assertThat(JsonPath.<String>read(created, "$.note"))
                .isEqualTo("事業部の管理職");
        mvc.perform(get("/api/role-rules/" + id + "/members").header(HttpHeaders.AUTHORIZATION, sysops))
                .andExpect(jsonPath("$[*].username", contains("bucho")));
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, login("bucho", "viewer123")))
                .andExpect(jsonPath("$.roles", hasItem("viewer")));

        // 使用中の部署・ロールは削除できない
        mvc.perform(delete("/api/depts/" + ss).param("version", "0").header(HttpHeaders.AUTHORIZATION, adminToken()))
                .andExpect(status().isConflict());
        // 本部長：社員はいないがルールで使用中
        var p30 = idOf("/api/positions", "P30", sysops);
        String p30Rule = JsonPath.read(body(json(post("/api/role-rules"), sysops, """
                        {"positionId":"%s","includeChildren":false,"positionAndAbove":true,"roleId":"%s"}""".formatted(p30, viewer))), "$.id");
        mvc.perform(delete("/api/positions/" + p30)
                        .param("version", "0")
                        .header(HttpHeaders.AUTHORIZATION, adminToken()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.positionInRoleRule"));
        mvc.perform(delete("/api/role-rules/" + p30Rule)
                        .param("version", "0")
                        .header(HttpHeaders.AUTHORIZATION, sysops))
                .andExpect(status().isNoContent());
        mvc.perform(delete("/api/system/roles/" + viewer)
                        .param("version", "0")
                        .header(HttpHeaders.AUTHORIZATION, adminToken()))
                .andExpect(status().isConflict());

        // 編集（楽観ロック）と削除
        var update =
                "{\"positionId\":\"%s\",\"includeChildren\":false,\"positionAndAbove\":false,\"roleId\":\"%s\",\"version\":%d}";
        mvc.perform(json(put("/api/role-rules/" + id), sysops, update.formatted(p60, viewer, 0)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deptId").isEmpty())
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.memberCount").value(1)); // 伊藤（総務部 課長）
        mvc.perform(json(put("/api/role-rules/" + id), sysops, update.formatted(p60, viewer, 0)))
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/role-rules/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, sysops))
                .andExpect(status().isConflict());
        mvc.perform(delete("/api/role-rules/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, sysops))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/role-rules").header(HttpHeaders.AUTHORIZATION, sysops))
                .andExpect(jsonPath("$", hasSize(16)));
    }

    @Test
    void matchedRolesForDeptPositionAndType() throws Exception {
        var admin = adminToken();
        var hrDept = idOf("/api/depts", "HR", admin);
        var bucho = idOf("/api/positions", "P50", admin);
        // 人事部・部長・正社員：全員のロール + 部長以上 + 人事部（同じロールは最初のルールだけ）
        mvc.perform(get("/api/role-rules/matched-roles?deptId=" + hrDept + "&positionId=" + bucho
                                + "&employeeType=regular")
                        .header(HttpHeaders.AUTHORIZATION, admin)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].roleName", contains("基本利用", "申請承認", "経営分析", "人事管理")))
                .andExpect(jsonPath("$[1].source").value("権限ルール：部長以上"));
        // BP は社員種別のルールに当たらない；条件なしは空
        mvc.perform(get("/api/role-rules/matched-roles?employeeType=partner").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$", hasSize(0)));
        mvc.perform(get("/api/role-rules/matched-roles?employeeType=xxx").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isBadRequest());
        // ロール一覧と同じ権限（一般社員は見られない）
        mvc.perform(get("/api/role-rules/matched-roles")
                        .header(HttpHeaders.AUTHORIZATION, login("member", "viewer123")))
                .andExpect(status().isForbidden());
    }

    @Test
    void needsRolePermissions() throws Exception {
        var hr = login("hr", "viewer123");
        mvc.perform(get("/api/role-rules").header(HttpHeaders.AUTHORIZATION, hr))
                .andExpect(status().isForbidden());
        mvc.perform(json(post("/api/role-rules/preview"), hr, "{\"includeChildren\":true,\"positionAndAbove\":false}"))
                .andExpect(status().isForbidden());
    }
}
