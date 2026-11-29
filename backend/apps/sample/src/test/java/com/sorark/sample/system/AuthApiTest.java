package com.sorark.sample.system;

import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sorark.sample.ApiTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

/** 框架 raku-system 的登录接口（在示例系统中做回归测试）。 */
class AuthApiTest extends ApiTestSupport {

    @Test
    void loginReturnsTokenAndCurrentUser() throws Exception {
        mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"admin\",\"password\":\"admin123\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isString())
                .andExpect(jsonPath("$.user.username").value("admin"))
                .andExpect(jsonPath("$.user.roles", contains("admin")))
                .andExpect(jsonPath("$.user.permissions", contains("*")));
    }

    @Test
    void wrongPasswordReturnsLocalizedMessage() throws Exception {
        mvc.perform(post("/api/auth/login")
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"admin\",\"password\":\"wrong-pass\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.badCredentials"))
                .andExpect(jsonPath("$.message").value("ユーザー名またはパスワードが正しくありません"));
    }

    @Test
    void accountIsLockedAfterRepeatedFailures() throws Exception {
        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/auth/login")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"username\":\"user1\",\"password\":\"wrong-pass\"}"))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"user1\",\"password\":\"viewer123\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("error.accountLocked"));
    }

    @Test
    void meRequiresTokenAndReturnsLocalized401() throws Exception {
        mvc.perform(get("/api/auth/me").header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message").value("登录已过期，请重新登录"));
    }

    @Test
    void meReturnsRolesAndPermissionsFromDatabase() throws Exception {
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, login("viewer", "viewer123")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("viewer"))
                .andExpect(jsonPath("$.roles", contains("viewer")))
                .andExpect(jsonPath("$.permissions", contains("customer:view")));
    }

    @Test
    void changePasswordRequiresCurrentPassword() throws Exception {
        var token = login("user2", "viewer123");
        mvc.perform(put("/api/auth/password")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"oldPassword\":\"wrong\",\"newPassword\":\"new-password\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.oldPasswordIncorrect"));
        mvc.perform(put("/api/auth/password")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"oldPassword\":\"viewer123\",\"newPassword\":\"short\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.passwordTooShort"));
        mvc.perform(put("/api/auth/password")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"oldPassword\":\"viewer123\",\"newPassword\":\"new-password\"}"))
                .andExpect(status().isNoContent());
        login("user2", "new-password");
    }

    @Test
    void passwordPolicyIsExposedToLoggedInUsers() throws Exception {
        mvc.perform(get("/api/auth/password-policy").header(HttpHeaders.AUTHORIZATION, login("viewer", "viewer123")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.minLength").value(8));
    }

    @Test
    void validationErrorsListEveryField() throws Exception {
        mvc.perform(post("/api/system/users")
                        .header(HttpHeaders.AUTHORIZATION, adminToken())
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"a\",\"password\":\"x\",\"name\":\"\",\"email\":\"bad\","
                                + "\"roleIds\":[],\"status\":\"active\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.validation"))
                .andExpect(jsonPath("$.fieldErrors.username").exists())
                .andExpect(jsonPath("$.fieldErrors.name").value("必填"))
                .andExpect(jsonPath("$.fieldErrors.email").value("邮箱格式不正确"));
    }
}
