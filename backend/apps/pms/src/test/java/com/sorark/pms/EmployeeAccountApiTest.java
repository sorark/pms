package com.sorark.pms;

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
        mvc.perform(json(
                        post("/api/employees/" + id + "/account"),
                        admin,
                        "{\"username\":\"watanabe\",\"password\":\"watanabe-pass\",\"roleIds\":[\"" + viewer
                                + "\"],\"version\":0}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("watanabe"))
                .andExpect(jsonPath("$.userId").isNotEmpty())
                .andExpect(jsonPath("$.version").value(1));

        // 姓名、邮箱取自社員；可以用新账号登录，并按角色拥有权限
        mvc.perform(get("/api/system/users?keyword=watanabe").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[0].name").value("渡辺 翔"))
                .andExpect(jsonPath("$.list[0].email").value("sho.watanabe@example.com"));
        var token = login("watanabe", "watanabe-pass");
        mvc.perform(get("/api/employees").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk());

        // 已有账号时不能再创建
        mvc.perform(json(
                        post("/api/employees/" + id + "/account"),
                        admin,
                        "{\"username\":\"watanabe2\",\"password\":\"watanabe-pass\",\"roleIds\":[],\"version\":1}"))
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
                        "{\"username\":\"VIEWER\",\"password\":\"long-enough\",\"roleIds\":[],\"version\":0}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.username").exists());
        // 密码太短：显示在密码下
        mvc.perform(json(
                        post("/api/employees/" + id + "/account"),
                        admin,
                        "{\"username\":\"takahashi\",\"password\":\"short\",\"roleIds\":[],\"version\":0}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.password").exists());
        // 旧版本
        mvc.perform(json(
                        post("/api/employees/" + id + "/account"),
                        admin,
                        "{\"username\":\"takahashi\",\"password\":\"long-enough\",\"roleIds\":[],\"version\":5}"))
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
                        "{\"username\":\"ito\",\"password\":\"long-enough\",\"roleIds\":[],\"version\":0}"))
                .andExpect(status().isForbidden());
    }

    private static final String NEW_EMPLOYEE = """
            {"code":"E9101","type":"regular","name":"新人 四郎","nameKana":"シンジン シロウ",
             "hireDate":"2026-04-01","email":"shiro@example.com"%s}""";

    @Test
    void createsEmployeeWithAccountInOneRequest() throws Exception {
        var admin = adminToken();
        var viewer = roleId("viewer", admin);
        mvc.perform(json(
                        post("/api/employees"),
                        admin,
                        NEW_EMPLOYEE.formatted(",\"account\":{\"username\":\"shiro\",\"password\":\"shiro-pass\","
                                + "\"roleIds\":[\"" + viewer + "\"]}")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("shiro"))
                .andExpect(jsonPath("$.userId").isNotEmpty());
        mvc.perform(get("/api/system/users?keyword=shiro").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[0].name").value("新人 四郎"))
                .andExpect(jsonPath("$.list[0].email").value("shiro@example.com"));
        login("shiro", "shiro-pass");
    }

    @Test
    void accountErrorsAreShownUnderAccountAndNothingIsSaved() throws Exception {
        var admin = adminToken();
        // 用户名重复：显示在 account.username 下，社員也不保存
        mvc.perform(json(
                        post("/api/employees"),
                        admin,
                        NEW_EMPLOYEE.formatted(
                                ",\"account\":{\"username\":\"viewer\",\"password\":\"long-enough\",\"roleIds\":[]}")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors['account.username']").exists());
        // 密码太短
        mvc.perform(json(
                        post("/api/employees"),
                        admin,
                        NEW_EMPLOYEE.formatted(
                                ",\"account\":{\"username\":\"shiro\",\"password\":\"short\",\"roleIds\":[]}")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['account.password']").exists());
        // 格式错误（Bean Validation）
        mvc.perform(json(
                        post("/api/employees"),
                        admin,
                        NEW_EMPLOYEE.formatted(",\"account\":{\"username\":\"x\",\"password\":\"\",\"roleIds\":[]}")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors['account.username']").exists())
                .andExpect(jsonPath("$.fieldErrors['account.password']").exists());
        mvc.perform(get("/api/employees?keyword=E9101").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void createWithAccountNeedsUserEditPermission() throws Exception {
        var hr = login("hr", "viewer123");
        mvc.perform(json(
                        post("/api/employees"),
                        hr,
                        NEW_EMPLOYEE.formatted(
                                ",\"account\":{\"username\":\"shiro\",\"password\":\"long-enough\",\"roleIds\":[]}")))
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
                        edit.formatted(",\"version\":0,\"account\":{\"username\":\"shiro\",\"password\":\"shiro-pass\","
                                + "\"roleIds\":[]}")))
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
                        edit.formatted(
                                ",\"version\":1,\"account\":{\"username\":\"shiro2\",\"password\":\"shiro-pass\","
                                        + "\"roleIds\":[]}")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.accountExists"));
    }
}
