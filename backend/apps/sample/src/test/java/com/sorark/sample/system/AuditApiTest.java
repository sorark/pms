package com.sorark.sample.system;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.sample.ApiTestSupport;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 操作日志与字段级变更。字段变更在事务提交时写入，所以这里不使用测试事务（真实提交），
 * 用例结束前删除自己创建的数据。
 */
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class AuditApiTest extends ApiTestSupport {

    private String body(org.springframework.test.web.servlet.RequestBuilder req) throws Exception {
        return mvc.perform(req).andReturn().getResponse().getContentAsString();
    }

    @Test
    void customerChangesAreLoggedWithFieldDiffs() throws Exception {
        var admin = adminToken();
        var created = body(
                post("/api/customers")
                        .header(HttpHeaders.AUTHORIZATION, admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                "{\"name\":\"审计客户\",\"email\":\"audit@example.com\",\"level\":\"normal\",\"status\":\"active\",\"currency\":\"JPY\"}"));
        String id = JsonPath.read(created, "$.id");
        mvc.perform(
                        put("/api/customers/" + id)
                                .header(HttpHeaders.AUTHORIZATION, admin)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"name\":\"审计客户改\",\"email\":\"audit@example.com\",\"level\":\"key\",\"status\":\"active\",\"currency\":\"JPY\",\"version\":0}"))
                .andExpect(status().isOk());
        mvc.perform(delete("/api/customers/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNoContent());

        // 三条操作日志，新建时自动取到新客户的 ID
        var logs = body(get("/api/system/audit-logs?targetType=customer&targetId=" + id + "&sort=createdAt.asc")
                .header(HttpHeaders.AUTHORIZATION, admin));
        List<String> actions = JsonPath.read(logs, "$.list[*].action");
        org.assertj.core.api.Assertions.assertThat(actions)
                .containsExactly("customer.create", "customer.update", "customer.delete");
        List<String> usernames = JsonPath.read(logs, "$.list[*].username");
        org.assertj.core.api.Assertions.assertThat(usernames).containsOnly("admin");
        String updateLogId = JsonPath.read(logs, "$.list[1].id");

        // 修改操作的字段变化：只记录变化的字段
        mvc.perform(get("/api/system/audit-logs/" + updateLogId + "/changes").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$[0].operation").value("update"))
                .andExpect(jsonPath("$[0].changes[*].field", contains("level", "name")))
                .andExpect(jsonPath("$[0].changes[?(@.field=='name')].old[0]", contains("审计客户")))
                .andExpect(jsonPath("$[0].changes[?(@.field=='name')].new[0]", contains("审计客户改")));

        // 这条数据的修改历史（新的在前）
        mvc.perform(get("/api/system/audit-changes?entityType=customer&entityId=" + id)
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$[*].operation", contains("delete", "update", "create")));
    }

    @Test
    void failuresAndLoginsAreLogged() throws Exception {
        var viewer = login("viewer", "viewer123");
        mvc.perform(
                        post("/api/customers")
                                .header(HttpHeaders.AUTHORIZATION, viewer)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"name\":\"越权\",\"email\":\"deny@example.com\",\"level\":\"key\",\"status\":\"active\",\"currency\":\"JPY\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"user3\",\"password\":\"wrong-pass\"}"))
                .andExpect(status().isBadRequest());

        var admin = adminToken();
        mvc.perform(get("/api/system/audit-logs?action=customer.create&success=false")
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[0].username").value("viewer"))
                .andExpect(jsonPath("$.list[0].errorCode").value("error.forbidden"));
        mvc.perform(get("/api/system/audit-logs?action=auth.login&keyword=user3")
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[0].success").value(false))
                .andExpect(jsonPath("$.list[0].errorCode").value("error.badCredentials"));
        mvc.perform(get("/api/system/audit-logs?action=auth.login&success=true")
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[*].username", hasItem("viewer")));
    }

    @Test
    void rolePermissionChangesAreRecorded() throws Exception {
        var admin = adminToken();
        var created = body(post("/api/system/roles")
                .header(HttpHeaders.AUTHORIZATION, admin)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"code\":\"audit-test\",\"name\":\"审计测试\",\"permissions\":[\"customer:view\"]}"));
        String id = JsonPath.read(created, "$.id");
        try {
            mvc.perform(
                            put("/api/system/roles/" + id)
                                    .header(HttpHeaders.AUTHORIZATION, admin)
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            "{\"name\":\"审计测试\",\"permissions\":[\"customer:view\",\"customer:edit\"],\"version\":0}"))
                    .andExpect(status().isOk());
            mvc.perform(get("/api/system/audit-changes?entityType=role&entityId=" + id)
                            .header(HttpHeaders.AUTHORIZATION, admin))
                    .andExpect(jsonPath("$[0].changes[0].field").value("permissions"))
                    .andExpect(jsonPath("$[0].changes[0].old", contains("customer:view")))
                    .andExpect(jsonPath("$[0].changes[0].new", contains("customer:edit", "customer:view")));
        } finally {
            mvc.perform(
                    delete("/api/system/roles/" + id).param("version", "1").header(HttpHeaders.AUTHORIZATION, admin));
        }
    }

    @Test
    void auditLogsRequirePermission() throws Exception {
        mvc.perform(get("/api/system/audit-logs").header(HttpHeaders.AUTHORIZATION, login("viewer", "viewer123")))
                .andExpect(status().isForbidden());
    }
}
