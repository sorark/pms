package com.sorark.sample.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.sample.ApiTestSupport;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** 创建人 / 更新人 / 更新时间由框架自动填写（AuditableEntity）。 */
class AuditableColumnsApiTest extends ApiTestSupport {

    private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder req, String token, String body) {
        return req.header(HttpHeaders.AUTHORIZATION, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body);
    }

    private String body(MockHttpServletRequestBuilder req) throws Exception {
        return mvc.perform(req).andReturn().getResponse().getContentAsString();
    }

    private static Instant instant(String json, String path) {
        return Instant.parse(JsonPath.<String>read(json, path));
    }

    @Test
    void createdAndUpdatedByAreFilledAutomatically() throws Exception {
        var admin = adminToken();
        String adminName = JsonPath.read(body(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, admin)), "$.name");

        var created = body(
                json(
                        post("/api/customers"),
                        admin,
                        "{\"name\":\"审计字段\",\"email\":\"columns@example.com\",\"level\":\"normal\",\"status\":\"active\",\"currency\":\"JPY\"}"));
        String id = JsonPath.read(created, "$.id");
        assertThat(JsonPath.<String>read(created, "$.createdByName")).isEqualTo(adminName);
        assertThat(JsonPath.<String>read(created, "$.updatedByName")).isEqualTo(adminName);
        assertThat(instant(created, "$.updatedAt")).isEqualTo(instant(created, "$.createdAt"));

        // user1 属于编辑角色，修改后更新人变为 user1，创建人不变
        var user1 = login("user1", "viewer123");
        var updated = body(
                json(
                        put("/api/customers/" + id),
                        user1,
                        "{\"name\":\"审计字段改\",\"email\":\"columns@example.com\",\"level\":\"key\",\"status\":\"active\",\"currency\":\"JPY\",\"version\":0}"));
        assertThat(JsonPath.<String>read(updated, "$.createdByName")).isEqualTo(adminName);
        assertThat(JsonPath.<String>read(updated, "$.updatedByName")).isEqualTo("张伟");
        assertThat(instant(updated, "$.updatedAt")).isAfter(instant(updated, "$.createdAt"));
        assertThat(instant(updated, "$.createdAt")).isEqualTo(instant(created, "$.createdAt"));

        // 列表中同样返回，且可按更新时间排序
        mvc.perform(get("/api/customers?sort=updatedAt.desc").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[0].id").value(id))
                .andExpect(jsonPath("$.list[0].updatedByName").value("张伟"));
    }

    @Test
    void dataCreatedWithoutLoginHasNoOperator() throws Exception {
        mvc.perform(get("/api/customers?sort=createdAt.asc").header(HttpHeaders.AUTHORIZATION, adminToken()))
                .andExpect(jsonPath("$.list[0].createdByName").doesNotExist())
                .andExpect(jsonPath("$.list[0].updatedAt").exists());
    }

    @Test
    void loginDoesNotCountAsUpdate() throws Exception {
        var admin = adminToken();
        var before = body(get("/api/system/users?keyword=user3").header(HttpHeaders.AUTHORIZATION, admin));

        login("user3", "viewer123");
        mvc.perform(json(post("/api/auth/login"), "", "{\"username\":\"user3\",\"password\":\"wrong-pass\"}"))
                .andExpect(status().isBadRequest());

        var after = body(get("/api/system/users?keyword=user3").header(HttpHeaders.AUTHORIZATION, admin));
        assertThat(JsonPath.<String>read(after, "$.list[0].lastLoginAt")).isNotNull();
        assertThat(JsonPath.<String>read(after, "$.list[0].updatedAt"))
                .isEqualTo(JsonPath.<String>read(before, "$.list[0].updatedAt"));
        assertThat(JsonPath.<Integer>read(after, "$.list[0].version"))
                .isEqualTo(JsonPath.<Integer>read(before, "$.list[0].version"));
    }

    @Test
    void collectionOnlyChangeCountsAsUpdate() throws Exception {
        var admin = adminToken();
        String adminName = JsonPath.read(body(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, admin)), "$.name");
        var roles = body(get("/api/system/roles").header(HttpHeaders.AUTHORIZATION, admin));
        String viewer =
                JsonPath.<List<String>>read(roles, "$[?(@.code=='viewer')].id").getFirst();
        String before = JsonPath.<List<String>>read(roles, "$[?(@.code=='viewer')].updatedAt")
                .getFirst();

        // 只改权限（集合字段），名称、描述不变
        var updated = body(
                json(
                        put("/api/system/roles/" + viewer),
                        admin,
                        "{\"name\":\"访客\",\"description\":\"只读\",\"permissions\":[\"customer:view\",\"system:user:view\"],\"version\":0}"));
        assertThat(JsonPath.<String>read(updated, "$.updatedByName")).isEqualTo(adminName);
        assertThat(Instant.parse(JsonPath.read(updated, "$.updatedAt"))).isAfter(Instant.parse(before));
    }
}
