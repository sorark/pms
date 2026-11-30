package com.sorark.sample.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.sample.ApiTestSupport;
import jakarta.persistence.EntityManager;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** 逻辑删除：接口上看不到，数据库中保留（deleted_at），唯一值可以再次使用。 */
class SoftDeleteApiTest extends ApiTestSupport {

    @Autowired
    EntityManager em;

    @Autowired
    JdbcClient jdbc;

    private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder req, String token, String body) {
        return req.header(HttpHeaders.AUTHORIZATION, token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body);
    }

    private String body(MockHttpServletRequestBuilder req) throws Exception {
        return mvc.perform(req).andReturn().getResponse().getContentAsString();
    }

    private boolean softDeleted(String table, String id) {
        em.flush();
        return jdbc.sql("select deleted_at is not null from " + table + " where id = :id")
                .param("id", UUID.fromString(id))
                .query(Boolean.class)
                .single();
    }

    @Test
    void deletedCustomerIsHiddenButKeptAndEmailCanBeReused() throws Exception {
        var admin = adminToken();
        var customer =
                "{\"name\":\"将被删除\",\"email\":\"Reuse@example.com\",\"level\":\"normal\",\"status\":\"active\",\"currency\":\"JPY\"}";
        String id = JsonPath.read(body(json(post("/api/customers"), admin, customer)), "$.id");

        mvc.perform(delete("/api/customers/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/customers/" + id).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/customers?keyword=reuse@").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.total").value(0));
        assertThat(softDeleted("customer", id)).isTrue();

        // 同一个邮箱可以再次登记（大小写不同也视为同一个）
        mvc.perform(json(post("/api/customers"), admin, customer.replace("Reuse@", "reuse@")))
                .andExpect(status().isCreated());
        mvc.perform(json(post("/api/customers"), admin, customer)).andExpect(status().isConflict());
    }

    @Test
    void deletedUserCannotLoginAndUsernameCanBeReused() throws Exception {
        var admin = adminToken();
        var user3 = login("user3", "viewer123");
        var list = body(get("/api/system/users?keyword=user3").header(HttpHeaders.AUTHORIZATION, admin));
        String id = JsonPath.read(list, "$.list[0].id");
        int version = JsonPath.read(list, "$.list[0].version");

        mvc.perform(delete("/api/system/users/" + id)
                        .param("version", String.valueOf(version))
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNoContent());
        assertThat(softDeleted("sys.app_user", id)).isTrue();
        // 已登录的 token 立即失效，也不能再登录
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, user3))
                .andExpect(status().isUnauthorized());
        mvc.perform(json(post("/api/auth/login"), "", "{\"username\":\"user3\",\"password\":\"viewer123\"}"))
                .andExpect(status().isBadRequest());
        // 用户名可以再次使用
        mvc.perform(
                        json(
                                post("/api/system/users"),
                                admin,
                                "{\"username\":\"user3\",\"password\":\"another-pass\",\"name\":\"新三\",\"roleIds\":[],\"status\":\"active\"}"))
                .andExpect(status().isCreated());
    }

    @Test
    void deletedRoleIsRemovedFromUsersAndCodeCanBeReused() throws Exception {
        var admin = adminToken();
        var roles = body(get("/api/system/roles").header(HttpHeaders.AUTHORIZATION, admin));
        String editor =
                JsonPath.<List<String>>read(roles, "$[?(@.code=='editor')].id").getFirst();
        int editorVersion = JsonPath.<List<Integer>>read(roles, "$[?(@.code=='editor')].version")
                .getFirst();
        mvc.perform(get("/api/system/users?roleId=" + editor).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.total").value(4));

        mvc.perform(delete("/api/system/roles/" + editor)
                        .param("version", String.valueOf(editorVersion))
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNoContent());
        assertThat(softDeleted("sys.role", editor)).isTrue();
        em.clear();
        mvc.perform(get("/api/system/users?roleId=" + editor).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.total").value(0));
        // 原来的编辑用户失去该角色的权限
        mvc.perform(
                        post("/api/customers")
                                .header(HttpHeaders.AUTHORIZATION, login("user1", "viewer123"))
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"name\":\"无权\",\"email\":\"x@example.com\",\"level\":\"key\",\"status\":\"active\",\"currency\":\"JPY\"}"))
                .andExpect(status().isForbidden());
        // 角色编码可以再次使用
        mvc.perform(json(post("/api/system/roles"), admin, "{\"code\":\"editor\",\"name\":\"新编辑\",\"permissions\":[]}"))
                .andExpect(status().isCreated());
    }
}
