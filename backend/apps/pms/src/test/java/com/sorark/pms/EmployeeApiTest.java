package com.sorark.pms;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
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

class EmployeeApiTest extends ApiTestSupport {

    private static final String NEW_EMPLOYEE = """
            {"code":"E9001","type":"regular","name":"新人 次郎","nameKana":"シンジン　ジロウ","nameRomaji":"Jiro Shinjin",
             "gender":"male","hireDate":"2026-04-01","email":"jiro@example.com","postalCode":"1050011"%s}""";

    private String newEmployee(String extra) {
        return NEW_EMPLOYEE.formatted(extra);
    }

    @Test
    void listFiltersAndSorts() throws Exception {
        var token = adminToken();
        // 默认按社員コード升序
        mvc.perform(get("/api/employees?pageSize=100").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(16))
                .andExpect(jsonPath("$.list[0].code").value("B0001"));

        mvc.perform(get("/api/employees?type=partner&pageSize=100").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.total").value(4))
                .andExpect(jsonPath("$.list[*].type", everyItem(is("partner"))));

        // 退職日已过的为退職
        mvc.perform(get("/api/employees?status=retired").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.list[*].code", contains("B0004", "E0011")))
                .andExpect(jsonPath("$.list[*].status", everyItem(is("retired"))));
        mvc.perform(get("/api/employees?status=active&pageSize=100").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.total").value(14));

        // 部署筛选包含下位部署：開発本部 = 本部直属 + 第一部 + 第二部
        var dev = idOf("/api/depts", "DEV", token);
        mvc.perform(get("/api/employees?pageSize=100&deptId=" + dev).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.total").value(12));

        // 关键字：カナ、ローマ字、コード
        mvc.perform(get("/api/employees?keyword=タナカ").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.list[0].code").value("E0005"))
                .andExpect(jsonPath("$.list[0].username").value("viewer"));
        mvc.perform(get("/api/employees?keyword=yamada").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.total").value(1));

        mvc.perform(get("/api/employees?sort=hireDate.desc").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.list[0].code").value("B0003"));
        mvc.perform(get("/api/employees?type=unknown").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isBadRequest());
    }

    @Test
    void crudFlow() throws Exception {
        var token = adminToken();
        var dev1 = idOf("/api/depts", "DEV1", token);
        var created = body(json(post("/api/employees"), token, newEmployee(",\"deptId\":\"" + dev1 + "\"")));
        String id = JsonPath.read(created, "$.id");
        org.assertj.core.api.Assertions.assertThat(JsonPath.<String>read(created, "$.postalCode"))
                .isEqualTo("105-0011");
        org.assertj.core.api.Assertions.assertThat(JsonPath.<String>read(created, "$.status"))
                .isEqualTo("active");

        mvc.perform(json(
                        put("/api/employees/" + id),
                        token,
                        newEmployee(",\"retireDate\":\"2026-11-30\",\"note\":\" 退職 \",\"version\":0")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(1))
                .andExpect(jsonPath("$.status").value("retired"))
                .andExpect(jsonPath("$.deptId").isEmpty())
                .andExpect(jsonPath("$.note").value("退職"));

        // 旧 version 更新、删除：409
        mvc.perform(json(put("/api/employees/" + id), token, newEmployee(",\"version\":0")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
        mvc.perform(delete("/api/employees/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isConflict());

        mvc.perform(delete("/api/employees/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/employees/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isNotFound());
        // 删除后社員コード、メール可以再次使用
        mvc.perform(json(post("/api/employees"), token, newEmployee(""))).andExpect(status().isCreated());
    }

    @Test
    void validationErrorsAreReportedOnFields() throws Exception {
        var token = adminToken();
        mvc.perform(json(post("/api/employees"), token, """
                        {"code":"E 1","type":"regular","name":"","nameKana":"やまだ","nameRomaji":"山田",
                         "hireDate":"2026-04-01","email":"bad","phone":"abc","postalCode":"12-345"}"""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.code").value("只能包含字母、数字、_ 和 -"))
                .andExpect(jsonPath("$.fieldErrors.name").exists())
                .andExpect(jsonPath("$.fieldErrors.nameKana").value("请输入全角片假名"))
                .andExpect(jsonPath("$.fieldErrors.nameRomaji").exists())
                .andExpect(jsonPath("$.fieldErrors.email").exists())
                .andExpect(jsonPath("$.fieldErrors.phone").exists())
                .andExpect(jsonPath("$.fieldErrors.postalCode").value("请按 123-4567 的格式输入"));

        // 项目间检查：退職日早于入社日，显示在退職日下
        mvc.perform(json(post("/api/employees"), token, newEmployee(",\"retireDate\":\"2026-03-31\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.retireDate").value("离职日不能早于入职日"));
    }

    @Test
    void uniqueAndReferenceChecks() throws Exception {
        var token = adminToken();
        mvc.perform(json(post("/api/employees"), token, newEmployee("").replace("E9001", "e0001")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.code").value("该编码已被使用"));
        mvc.perform(json(post("/api/employees"), token, newEmployee("").replace("jiro@", "TARO.YAMADA@")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.email").value("该邮箱已被使用"));
        mvc.perform(json(
                        post("/api/employees"),
                        token,
                        newEmployee(",\"deptId\":\"" + java.util.UUID.randomUUID() + "\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.deptId").value("部门不存在"));
        mvc.perform(json(
                        post("/api/employees"),
                        token,
                        newEmployee(",\"positionId\":\"" + java.util.UUID.randomUUID() + "\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.positionId").value("职务不存在"));

        // 一个账号只能关联一个社員
        var viewer = body(get("/api/system/users?keyword=viewer").header(HttpHeaders.AUTHORIZATION, token));
        String viewerId = JsonPath.read(viewer, "$.list[0].id");
        mvc.perform(json(post("/api/employees"), token, newEmployee(",\"userId\":\"" + viewerId + "\"")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.userId").value("该用户已关联到其他社员"));
        mvc.perform(json(
                        post("/api/employees"),
                        token,
                        newEmployee(",\"userId\":\"" + java.util.UUID.randomUUID() + "\"")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.userId").exists());
    }

    @Test
    void permissions() throws Exception {
        mvc.perform(get("/api/employees")).andExpect(status().isUnauthorized());
        var viewer = login("viewer", "viewer123");
        mvc.perform(get("/api/employees").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk());
        mvc.perform(json(post("/api/employees"), viewer, newEmployee(""))).andExpect(status().isForbidden());
        var hr = login("hr", "viewer123");
        mvc.perform(json(post("/api/employees"), hr, newEmployee(""))).andExpect(status().isCreated());
        // 人事担当的角色有部署、役職的维护权限
        var codes = body(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, hr));
        org.assertj.core.api.Assertions.assertThat(JsonPath.<List<String>>read(codes, "$.permissions"))
                .contains("dept:edit", "position:edit")
                .doesNotContain("system:user:edit");
    }

    @Test
    void changeHistoryIsRecorded() throws Exception {
        var token = adminToken();
        var created = body(json(post("/api/employees"), token, newEmployee("")));
        String id = JsonPath.read(created, "$.id");
        mvc.perform(json(put("/api/employees/" + id), token, newEmployee(",\"phone\":\"03-1234-5678\",\"version\":0")))
                .andExpect(status().isOk());
        mvc.perform(get("/api/system/audit-changes?entityType=employee&entityId=" + id)
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].changes[*].field", hasItem("phone")))
                .andExpect(jsonPath("$[*].changes[*].field", not(hasItem("version"))));
    }
}
