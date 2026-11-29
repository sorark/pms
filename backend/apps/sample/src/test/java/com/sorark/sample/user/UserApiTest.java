package com.sorark.sample.user;

import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.sample.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

class UserApiTest extends ApiTestSupport {

    private static final String NEW_USER =
            "{\"name\":\"测试用户\",\"email\":\"new@example.com\",\"role\":\"editor\",\"status\":\"active\"}";

    @Test
    void listSupportsPagingFilteringAndSorting() throws Exception {
        var token = adminToken();
        // 59 = 2 个演示账号 + 57 个示例用户
        mvc.perform(get("/api/users?page=2&pageSize=10").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(59))
                .andExpect(jsonPath("$.page").value(2))
                .andExpect(jsonPath("$.list", hasSize(10)));

        mvc.perform(get("/api/users?role=admin&pageSize=100").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.list[*].role", everyItem(is("admin"))));

        mvc.perform(get("/api/users?keyword=user57").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].email").value("user57@example.com"));

        mvc.perform(get("/api/users?sort=createdAt.asc").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.list[0].email").value("user1@example.com"));
    }

    @Test
    void crudFlow() throws Exception {
        var token = adminToken();
        var created = mvc.perform(post("/api/users")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_USER))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.role").value("editor"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = JsonPath.read(created, "$.id");

        mvc.perform(put("/api/users/" + id)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_USER.replace("测试用户", "改名用户")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("改名用户"));

        mvc.perform(delete("/api/users/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/users/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("error.userNotFound"));
    }

    @Test
    void validationErrorsAreLocalized() throws Exception {
        mvc.perform(post("/api/users")
                        .header(HttpHeaders.AUTHORIZATION, adminToken())
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"a\",\"email\":\"bad\",\"role\":\"editor\",\"status\":\"active\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.name").value("2-20 个字符"))
                .andExpect(jsonPath("$.fieldErrors.email").value("邮箱格式不正确"));
    }

    @Test
    void duplicateEmailReturnsConflict() throws Exception {
        mvc.perform(post("/api/users")
                        .header(HttpHeaders.AUTHORIZATION, adminToken())
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "en")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_USER.replace("new@example.com", "user1@example.com")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Email already exists"));
    }

    @Test
    void viewerCannotModify() throws Exception {
        var token = login("viewer", "viewer123");
        mvc.perform(get("/api/users").header(HttpHeaders.AUTHORIZATION, token)).andExpect(status().isOk());
        mvc.perform(post("/api/users")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(NEW_USER))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("権限がありません"));
    }
}
