package com.sorark.sample.system;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.sample.ApiTestSupport;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

/** 框架 raku-system 的用户选项接口（可搜索下拉框的远程搜索）。 */
class UserOptionsApiTest extends ApiTestSupport {

    @Autowired
    private EntityManager em;

    @Test
    void anyLoggedInUserCanSearchByUsernameOrName() throws Exception {
        // viewer 没有用户管理权限；本系统配置 user-options-permission 为空，登录即可取选项
        var viewer = login("viewer", "viewer123");
        mvc.perform(get("/api/system/users").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isForbidden());

        mvc.perform(get("/api/system/users/options")
                        .param("keyword", "USER1")
                        .header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isOk())
                // user1、user10，按账号排序
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].username").value("user1"))
                .andExpect(jsonPath("$[0].name").value("张伟"))
                .andExpect(jsonPath("$[0].email").doesNotExist());

        mvc.perform(get("/api/system/users/options").param("keyword", "王芳").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$[0].username").value("user2"));
    }

    @Test
    void limitsResultsAndEscapesWildcards() throws Exception {
        var admin = adminToken();
        mvc.perform(get("/api/system/users/options").param("limit", "3").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$", hasSize(3)));
        mvc.perform(get("/api/system/users/options").param("limit", "999").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isOk());
        mvc.perform(get("/api/system/users/options").param("keyword", "%").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void resolvesSelectedValuesByIds() throws Exception {
        var admin = adminToken();
        var found = mvc.perform(get("/api/system/users/options")
                        .param("keyword", "user3")
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = JsonPath.read(found, "$[0].id");

        mvc.perform(get("/api/system/users/options").param("ids", id).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].username").value("user3"));
    }

    @Test
    void resolvesDeletedUsersButDoesNotSearchThem() throws Exception {
        var admin = adminToken();
        var created = mvc.perform(post("/api/system/users")
                        .header(HttpHeaders.AUTHORIZATION, admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"leaver\",\"password\":\"leaver-pass\",\"name\":\"离职者\","
                                + "\"roleIds\":[],\"status\":\"active\"}"))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = JsonPath.read(created, "$.id");
        mvc.perform(delete("/api/system/users/" + id).param("version", "0").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNoContent());
        // 测试在同一事务中执行（最后回滚）：把 JPA 的写入刷到数据库，原生 SQL 才能看到
        em.flush();

        // 历史数据的负责人仍能显示姓名
        mvc.perform(get("/api/system/users/options").param("ids", id).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$[0].username").value("leaver"))
                .andExpect(jsonPath("$[0].name").value("离职者"));
        // 但不能再被选择
        mvc.perform(get("/api/system/users/options")
                        .param("keyword", "leaver")
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void requiresLogin() throws Exception {
        mvc.perform(get("/api/system/users/options")).andExpect(status().isUnauthorized());
    }
}
