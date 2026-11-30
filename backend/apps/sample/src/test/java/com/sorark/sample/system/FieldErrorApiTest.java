package com.sorark.sample.system;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sorark.sample.ApiTestSupport;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

/** ApiException.withField：业务检查的错误带 fieldErrors，前端显示在对应输入项下。 */
class FieldErrorApiTest extends ApiTestSupport {

    private org.springframework.test.web.servlet.ResultActions postJson(String url, String body) throws Exception {
        return mvc.perform(post(url)
                .header(HttpHeaders.AUTHORIZATION, adminToken())
                .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body));
    }

    @Test
    void notExistingReferenceIsReportedOnTheField() throws Exception {
        postJson(
                        "/api/system/users",
                        "{\"username\":\"someone\",\"password\":\"someone-pass\",\"name\":\"某人\",\"deptId\":\""
                                + UUID.randomUUID() + "\",\"roleIds\":[],\"status\":\"active\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.deptNotFound"))
                .andExpect(jsonPath("$.message").value("部门不存在"))
                .andExpect(jsonPath("$.fieldErrors.deptId").value("部门不存在"));

        postJson("/api/system/depts", "{\"parentId\":\"" + UUID.randomUUID() + "\",\"name\":\"x\",\"sort\":1}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.parentId").value("部门不存在"));
    }

    @Test
    void duplicateKeepsStatusAndAddsField() throws Exception {
        postJson(
                        "/api/system/users",
                        "{\"username\":\"ADMIN\",\"password\":\"someone-pass\",\"name\":\"重复\",\"roleIds\":[],"
                                + "\"status\":\"active\"}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.usernameExists"))
                .andExpect(jsonPath("$.fieldErrors.username").exists());
    }

    @Test
    void errorWithoutFieldHasNoFieldErrors() throws Exception {
        postJson("/api/system/roles", "{\"code\":\"admin\",\"name\":\"x\",\"permissions\":[]}")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.fieldErrors.code").exists());
        // 不属于某个输入项的错误：只有 message
        mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"admin\",\"password\":\"wrong-pass\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.badCredentials"))
                .andExpect(jsonPath("$.fieldErrors").doesNotExist());
    }
}
