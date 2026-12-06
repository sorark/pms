package com.sorark.pms;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/** 从社員画面创建登录账号。 */
class EmployeeAccountApiTest extends ApiTestSupport {

    private String employeeId(String code, String token) throws Exception {
        var list = body(get("/api/employees?keyword=" + code).header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.read(list, "$.list[0].id");
    }

    private String roleId(String code, String token) throws Exception {
        var roles = body(get("/api/system/roles").header(HttpHeaders.AUTHORIZATION, token));
        return JsonPath.<List<String>>read(roles, "$[?(@.code=='" + code + "')].id")
                .getFirst();
    }

    @Test
    void createsAccountFromEmployeeAndLinksIt() throws Exception {
        var admin = adminToken();
        var id = employeeId("E0007", admin);
        var viewer = roleId("viewer", admin);
        var created = body(json(
                post("/api/employees/" + id + "/account"),
                admin,
                "{\"username\":\"watanabe\",\"roleIds\":[\"" + viewer + "\"],\"version\":0}"));
        assertThat(JsonPath.<String>read(created, "$.username")).isEqualTo("watanabe");
        assertThat(JsonPath.<Integer>read(created, "$.version")).isEqualTo(1);

        // 姓名、邮箱取自社員；密码未设置（本人通过设置密码链接设置后可以登录），并按角色拥有权限
        mvc.perform(get("/api/system/users?keyword=watanabe").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[0].name").value("渡辺 翔"))
                .andExpect(jsonPath("$.list[0].email").value("sho.watanabe@example.com"))
                .andExpect(jsonPath("$.list[0].passwordSet").value(false));
        setPasswordByLink(JsonPath.read(created, "$.userId"), "watanabe-pass");
        var token = login("watanabe", "watanabe-pass");
        mvc.perform(get("/api/employees").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk());

        // 已有账号时不能再创建
        mvc.perform(json(
                        post("/api/employees/" + id + "/account"),
                        admin,
                        "{\"username\":\"watanabe2\",\"roleIds\":[],\"version\":1}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.accountExists"));
    }

    @Test
    void errorsAreShownOnFieldsAndNothingIsCreated() throws Exception {
        var admin = adminToken();
        var id = employeeId("E0004", admin);
        // 用户名重复
        mvc.perform(json(
                        post("/api/employees/" + id + "/account"),
                        admin,
                        "{\"username\":\"VIEWER\",\"roleIds\":[],\"version\":0}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.username").exists());
        // 旧版本
        mvc.perform(json(
                        post("/api/employees/" + id + "/account"),
                        admin,
                        "{\"username\":\"takahashi\",\"roleIds\":[],\"version\":5}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
        mvc.perform(get("/api/system/users?keyword=takahashi").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/employees/" + id).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.userId").isEmpty());
    }

    @Test
    void needsUserEditPermission() throws Exception {
        // 人事担当：有社員编辑，但没有用户编辑 → 403（账号可以分配角色，属于系统管理权限）
        var hr = login("hr", "viewer123");
        var id = employeeId("E0006", hr);
        mvc.perform(json(
                        post("/api/employees/" + id + "/account"),
                        hr,
                        "{\"username\":\"ito\",\"roleIds\":[],\"version\":0}"))
                .andExpect(status().isForbidden());
    }

    private static final String NEW_EMPLOYEE = """
            {"code":"E9101","type":"regular","name":"新人 四郎","nameKana":"シンジン シロウ",
             "hireDate":"2026-04-01","email":"shiro@example.com"%s}""";

    @Test
    void createsEmployeeWithAccountInOneRequest() throws Exception {
        var admin = adminToken();
        var viewer = roleId("viewer", admin);
        var created = body(json(
                post("/api/employees"),
                admin,
                NEW_EMPLOYEE.formatted(",\"account\":{\"username\":\"shiro\",\"roleIds\":[\"" + viewer + "\"]}")));
        assertThat(JsonPath.<String>read(created, "$.username")).isEqualTo("shiro");
        mvc.perform(get("/api/system/users?keyword=shiro").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[0].name").value("新人 四郎"))
                .andExpect(jsonPath("$.list[0].email").value("shiro@example.com"));
        setPasswordByLink(JsonPath.read(created, "$.userId"), "shiro-pass");
        login("shiro", "shiro-pass");
    }

    @Test
    void accountErrorsAreShownUnderAccountAndNothingIsSaved() throws Exception {
        var admin = adminToken();
        // 用户名重复：显示在 account.username 下，社員也不保存
        mvc.perform(json(
                        post("/api/employees"),
                        admin,
                        NEW_EMPLOYEE.formatted(",\"account\":{\"username\":\"viewer\",\"roleIds\":[]}")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors['account.username']").exists());
        // 格式错误（Bean Validation）
        mvc.perform(json(
                        post("/api/employees"),
                        admin,
                        NEW_EMPLOYEE.formatted(",\"account\":{\"username\":\"x\",\"roleIds\":[]}")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['account.username']").exists());
        mvc.perform(get("/api/employees?keyword=E9101").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void createWithAccountNeedsUserEditPermission() throws Exception {
        var hr = login("hr", "viewer123");
        mvc.perform(json(
                        post("/api/employees"),
                        hr,
                        NEW_EMPLOYEE.formatted(",\"account\":{\"username\":\"shiro\",\"roleIds\":[]}")))
                .andExpect(status().isForbidden());
        // 不带账号时可以新建
        mvc.perform(json(post("/api/employees"), hr, NEW_EMPLOYEE.formatted("")))
                .andExpect(status().isCreated());
    }

    @Test
    void createsAccountWhenEditingEmployeeWithoutOne() throws Exception {
        var admin = adminToken();
        var created = body(json(post("/api/employees"), admin, NEW_EMPLOYEE.formatted("")));
        String id = JsonPath.read(created, "$.id");
        var edit = NEW_EMPLOYEE.replace("新人 四郎", "新人 四郎改");
        mvc.perform(json(
                        put("/api/employees/" + id),
                        admin,
                        edit.formatted(",\"version\":0,\"account\":{\"username\":\"shiro\",\"roleIds\":[]}")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("shiro"))
                .andExpect(jsonPath("$.version").value(1));
        // 账号的姓名取自修改后的社員
        mvc.perform(get("/api/system/users?keyword=shiro").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[0].name").value("新人 四郎改"));
        // 已有账号时不能再创建
        mvc.perform(json(
                        put("/api/employees/" + id),
                        admin,
                        edit.formatted(",\"version\":1,\"account\":{\"username\":\"shiro2\",\"roleIds\":[]}")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.accountExists"));
    }
}
