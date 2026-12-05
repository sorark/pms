package com.sorark.sample.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.raku.system.job.JobWorker;
import com.sorark.raku.system.notification.NotificationCleanupJob;
import com.sorark.raku.system.notification.NotificationService;
import com.sorark.sample.ApiTestSupport;
import com.sorark.sample.RecordingMailSender;
import jakarta.mail.Message;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;

/** 框架 raku-system 的系统内通知（sample：把客户分享给其他用户）。 */
class NotificationApiTest extends ApiTestSupport {

    @Autowired
    JdbcClient jdbc;

    @Autowired
    JobWorker worker;

    @Autowired
    RecordingMailSender mailSender;

    @Autowired
    NotificationService notifications;

    @AfterEach
    void reset() {
        mailSender.reset();
    }

    private UUID userId(String username) {
        return jdbc.sql("select id from sys.app_user where username = :u")
                .param("u", username)
                .query(UUID.class)
                .single();
    }

    private String customerId(String token) throws Exception {
        var list = mvc.perform(get("/api/customers")
                        .param("keyword", "customer1@example.com")
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(list, "$.list[0].id");
    }

    private void share(String token, String customerId, String body, int notified) throws Exception {
        mvc.perform(post("/api/customers/" + customerId + "/share")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.notified").value(notified));
    }

    @Test
    void notifiesOthersAndTranslatesForTheReader() throws Exception {
        var admin = adminToken();
        var viewer = login("viewer", "viewer123");
        var customer = customerId(admin);
        // 自己也在收件人中：不通知自己
        share(
                admin,
                customer,
                "{\"userIds\":[\"%s\",\"%s\"],\"mail\":false}".formatted(userId("viewer"), userId("admin")),
                1);

        mvc.perform(get("/api/notifications/unread-count").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.count").value(0));
        mvc.perform(get("/api/notifications/unread-count").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.count").value(1));
        // 文字按查看者的语言显示
        mvc.perform(get("/api/notifications")
                        .header(HttpHeaders.AUTHORIZATION, viewer)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].type").value("customer.shared"))
                .andExpect(jsonPath("$.list[0].title").value(org.hamcrest.Matchers.startsWith(adminName())))
                .andExpect(jsonPath("$.list[0].title").value(org.hamcrest.Matchers.containsString("を共有しました")))
                .andExpect(jsonPath("$.list[0].link").value("/customers?keyword=customer1%40example.com"))
                .andExpect(jsonPath("$.list[0].read").value(false))
                .andExpect(jsonPath("$.list[0].actorName").value(adminName()));
        mvc.perform(get("/api/notifications")
                        .header(HttpHeaders.AUTHORIZATION, viewer)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "en"))
                .andExpect(
                        jsonPath("$.list[0].title").value(org.hamcrest.Matchers.containsString("shared the customer")));
    }

    @Test
    void marksReadOnlyOwnNotifications() throws Exception {
        var admin = adminToken();
        var viewer = login("viewer", "viewer123");
        var customer = customerId(admin);
        var body = "{\"userIds\":[\"%s\"]}".formatted(userId("viewer"));
        share(admin, customer, body, 1);
        share(admin, customer, body, 1);

        var list = mvc.perform(get("/api/notifications").header(HttpHeaders.AUTHORIZATION, viewer))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String first = JsonPath.read(list, "$.list[0].id");
        // 他人的通知：与不存在相同
        mvc.perform(post("/api/notifications/" + first + "/read").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(status().isNotFound());
        mvc.perform(post("/api/notifications/" + first + "/read").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/notifications").param("unread", "true").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.total").value(1));

        mvc.perform(post("/api/notifications/read-all").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/notifications/unread-count").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.count").value(0));
        mvc.perform(get("/api/notifications").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.list[0].read").value(true));
    }

    @Test
    void sendsMailAsSystemJobWithoutExposingRecipients() throws Exception {
        var admin = adminToken();
        jdbc.sql("update sys.app_user set email = 'viewer@example.com' where username = 'viewer'")
                .update();
        share(admin, customerId(admin), "{\"userIds\":[\"%s\"],\"mail\":true}".formatted(userId("viewer")), 1);

        // 邮件任务没有提交人：不出现在操作人的任务中心
        mvc.perform(get("/api/jobs/recent").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list.length()").value(0));

        worker.runPending();
        assertThat(mailSender.sent).hasSize(1);
        var mail = mailSender.sent.getFirst();
        assertThat(mail.getRecipients(Message.RecipientType.TO)[0].toString()).isEqualTo("viewer@example.com");
        // 操作人的语言（zh-CN）
        assertThat(mail.getSubject()).isEqualTo(adminName() + " 向你分享了客户「" + customerName(admin) + "」");
        assertThat(mail.getContent().toString()).contains("请勿直接回复");
    }

    @Test
    void skipsDisabledUsersAndValidatesInput() throws Exception {
        var admin = adminToken();
        var customer = customerId(admin);
        jdbc.sql("update sys.app_user set status = 'DISABLED' where username = 'user1'")
                .update();
        share(admin, customer, "{\"userIds\":[\"%s\"]}".formatted(userId("user1")), 0);

        mvc.perform(post("/api/customers/" + customer + "/share")
                        .header(HttpHeaders.AUTHORIZATION, admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"userIds\":[]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.userIds").exists());
        mvc.perform(get("/api/notifications")).andExpect(status().isUnauthorized());
    }

    @Test
    void cleanupDeletesExpiredNotifications() throws Exception {
        var admin = adminToken();
        var viewerId = userId("viewer");
        share(admin, customerId(admin), "{\"userIds\":[\"%s\"]}".formatted(viewerId), 1);
        jdbc.sql("update sys.notification set created_at = :at where user_id = :u")
                .param("at", java.sql.Timestamp.from(Instant.now().minus(91, ChronoUnit.DAYS)))
                .param("u", viewerId)
                .update();
        share(admin, customerId(admin), "{\"userIds\":[\"%s\"]}".formatted(viewerId), 1);

        jdbc.sql("insert into sys.job (type, params) values (:t, '{}')")
                .param("t", NotificationCleanupJob.TYPE)
                .update();
        worker.runPending();
        assertThat(notifications.unreadCount(viewerId)).isEqualTo(1);
    }

    private String adminName() {
        return jdbc.sql("select name from sys.app_user where username = 'admin'")
                .query(String.class)
                .single();
    }

    private String customerName(String token) throws Exception {
        var list = mvc.perform(get("/api/customers")
                        .param("keyword", "customer1@example.com")
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(list, "$.list[0].name");
    }
}
