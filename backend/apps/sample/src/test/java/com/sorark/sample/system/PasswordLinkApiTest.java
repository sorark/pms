package com.sorark.sample.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.raku.system.job.JobWorker;
import com.sorark.sample.ApiTestSupport;
import com.sorark.sample.RecordingMailSender;
import jakarta.mail.Message;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** 框架 raku-system 的设置密码链接（新建用户的邀请、重置密码）。 */
class PasswordLinkApiTest extends ApiTestSupport {

    @Autowired
    RecordingMailSender mailSender;

    @Autowired
    JobWorker worker;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    EntityManager em;

    @AfterEach
    void reset() {
        mailSender.reset();
    }

    private MockHttpServletRequestBuilder json(MockHttpServletRequestBuilder req, String token, String body) {
        if (token != null) req = req.header(HttpHeaders.AUTHORIZATION, token);
        return req.header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                .contentType(MediaType.APPLICATION_JSON)
                .content(body);
    }

    private String body(MockHttpServletRequestBuilder req) throws Exception {
        return mvc.perform(req).andReturn().getResponse().getContentAsString();
    }

    /** 新建用户（不设密码） */
    private String createUser(String admin, String username, String email) throws Exception {
        var created = body(json(post("/api/system/users"), admin, """
                {"username":"%s","name":"新人","email":%s,"roleIds":[],"status":"active"}""".formatted(
                        username, email == null ? "null" : "\"" + email + "\"")));
        return JsonPath.read(created, "$.id");
    }

    private String linkToken(String admin, String userId) throws Exception {
        String url = JsonPath.read(
                body(json(post("/api/system/users/" + userId + "/password-link"), admin, "{\"delivery\":\"link\"}")),
                "$.url");
        return url.substring(url.indexOf("token=") + "token=".length());
    }

    private String setPassword(String token, String password) {
        return "{\"token\":\"%s\",\"password\":\"%s\"}".formatted(token, password);
    }

    @Test
    void newUserSetsOwnPasswordWithInviteLink() throws Exception {
        var admin = adminToken();
        var id = createUser(admin, "newbie", null);
        // 还没有密码：不能登录
        mvc.perform(get("/api/system/users/" + id).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.passwordSet").value(false));
        mvc.perform(json(post("/api/auth/login"), null, "{\"username\":\"newbie\",\"password\":\"anything\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.badCredentials"));

        // 没有邮箱：不能发邮件，生成链接（只返回这一次）
        mvc.perform(json(post("/api/system/users/" + id + "/password-link"), admin, "{\"delivery\":\"mail\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.userEmailMissing"));
        var link = body(json(post("/api/system/users/" + id + "/password-link"), admin, "{\"delivery\":\"link\"}"));
        assertThat(JsonPath.<String>read(link, "$.url")).startsWith("http://localhost:5173/set-password?token=");
        assertThat(JsonPath.<String>read(link, "$.purpose")).isEqualTo("invite");
        String url = JsonPath.read(link, "$.url");
        var token = url.substring(url.indexOf("token=") + "token=".length());

        // 本人打开链接（不需要登录）：确认账号
        mvc.perform(json(post("/api/auth/password-link/verify"), null, "{\"token\":\"" + token + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("newbie"))
                .andExpect(jsonPath("$.purpose").value("invite"));
        // 密码规则与修改密码相同（错误显示在密码下）
        mvc.perform(json(post("/api/auth/password-link"), null, setPassword(token, "short")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.password").exists());
        mvc.perform(json(post("/api/auth/password-link"), null, setPassword(token, "newbie-pass")))
                .andExpect(status().isNoContent());
        login("newbie", "newbie-pass");
        mvc.perform(get("/api/system/users/" + id).header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.passwordSet").value(true));

        // 只能使用一次
        mvc.perform(json(post("/api/auth/password-link/verify"), null, "{\"token\":\"" + token + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.passwordLinkUsed"))
                .andExpect(jsonPath("$.message").value("该链接已被使用。如果不是你本人使用的，请联系管理员"));
    }

    @Test
    void resetLinkReplacesOlderLinksAndExpires() throws Exception {
        var admin = adminToken();
        var viewerId = JsonPath.<String>read(
                body(get("/api/system/users?keyword=viewer").header(HttpHeaders.AUTHORIZATION, admin)), "$.list[0].id");
        var first = linkToken(admin, viewerId);
        var second = linkToken(admin, viewerId);
        // 发出新链接后，之前的链接作废
        mvc.perform(json(post("/api/auth/password-link/verify"), null, "{\"token\":\"" + first + "\"}"))
                .andExpect(jsonPath("$.code").value("error.passwordLinkInvalid"));
        mvc.perform(json(post("/api/auth/password-link/verify"), null, "{\"token\":\"" + second + "\"}"))
                .andExpect(jsonPath("$.purpose").value("reset"));
        // 重置前的密码仍可使用，直到本人设置新密码
        login("viewer", "viewer123");

        em.flush(); // 测试在同一事务中：先把 JPA 的写入发到数据库，原生 SQL 才能改到
        jdbc.sql("update sys.password_token set expires_at = now() - interval '1 minute' where used_at is null")
                .update();
        em.clear();
        mvc.perform(json(post("/api/auth/password-link"), null, setPassword(second, "viewer-new-pass")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.passwordLinkExpired"));
        mvc.perform(json(post("/api/auth/password-link/verify"), null, "{\"token\":\"nonsense\"}"))
                .andExpect(jsonPath("$.code").value("error.passwordLinkInvalid"));
    }

    @Test
    void mailsTheLinkToTheUser() throws Exception {
        var admin = adminToken();
        var id = createUser(admin, "mailed", "mailed@example.com");
        mvc.perform(json(post("/api/system/users/" + id + "/password-link"), admin, "{\"delivery\":\"mail\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.delivery").value("mail"))
                .andExpect(jsonPath("$.email").value("mailed@example.com"))
                .andExpect(jsonPath("$.url").doesNotExist());

        worker.runPending();
        assertThat(mailSender.sent).hasSize(1);
        var mail = mailSender.sent.getFirst();
        assertThat(mail.getRecipients(Message.RecipientType.TO)[0].toString()).isEqualTo("mailed@example.com");
        assertThat(mail.getSubject()).isEqualTo("请设置密码");
        var text = mail.getContent().toString();
        assertThat(text).contains("用户名：mailed").contains("http://localhost:5173/set-password?token=");

        // 邮件中的链接可以使用
        var token = text.replaceAll("(?s).*set-password\\?token=([A-Za-z0-9_-]+).*", "$1");
        mvc.perform(json(post("/api/auth/password-link"), null, setPassword(token, "mailed-pass")))
                .andExpect(status().isNoContent());
        login("mailed", "mailed-pass");
    }

    @Test
    void onlyUserEditorsCanIssueLinks() throws Exception {
        var admin = adminToken();
        var id = createUser(admin, "someone", null);
        mvc.perform(json(
                        post("/api/system/users/" + id + "/password-link"),
                        login("viewer", "viewer123"),
                        "{\"delivery\":\"link\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(json(post("/api/system/users/" + id + "/password-link"), null, "{\"delivery\":\"link\"}"))
                .andExpect(status().isUnauthorized());
        // 设置密码画面不登录也能取得密码规则
        mvc.perform(get("/api/auth/password-policy")).andExpect(status().isOk());
        // 操作日志
        mvc.perform(get("/api/system/audit-logs")
                        .param("action", "user.passwordLink")
                        .header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[0].targetId").value(id));
    }
}
