package com.sorark.pms;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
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
        var id = employeeId("E0003", admin);
        var viewer = roleId("viewer", admin);
        mvc.perform(json(
                        post("/api/employees/" + id + "/account"),
                        admin,
                        "{\"username\":\"suzuki\",\"password\":\"suzuki-pass\",\"roleIds\":[\"" + viewer
                                + "\"],\"version\":0}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("suzuki"))
                .andExpect(jsonPath("$.userId").isNotEmpty())
                .andExpect(jsonPath("$.version").value(1));

        // 姓名、邮箱取自社員；可以用新账号登录，并按角色拥有权限
        mvc.perform(get("/api/system/users?keyword=suzuki").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[0].name").value("鈴木 一郎"))
                .andExpect(jsonPath("$.list[0].email").value("ichiro.suzuki@example.com"));
        var token = login("suzuki", "suzuki-pass");
        mvc.perform(get("/api/employees").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk());

        // 已有账号时不能再创建
        mvc.perform(json(
                        post("/api/employees/" + id + "/account"),
                        admin,
                        "{\"username\":\"suzuki2\",\"password\":\"suzuki-pass\",\"roleIds\":[],\"version\":1}"))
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
}
