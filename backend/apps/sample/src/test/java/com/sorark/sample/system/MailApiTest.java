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
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;

/** 框架 raku-system 的发送邮件（MailService：作为后台任务发送，失败重试）。 */
class MailApiTest extends ApiTestSupport {

    @Autowired
    RecordingMailSender mailSender;

    @Autowired
    JobWorker worker;

    @Autowired
    JdbcClient jdbc;

    @AfterEach
    void reset() {
        mailSender.reset();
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

    private String send(String token, String customerId) throws Exception {
        var json = mvc.perform(post("/api/customers/" + customerId + "/mail")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"subject\":\"报价单\",\"text\":\"您好，\\n附上报价。\"}"))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.title").value("发送邮件"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(json, "$.id");
    }

    private String job(String token, String id, String path) throws Exception {
        var json = mvc.perform(get("/api/jobs/" + id).header(HttpHeaders.AUTHORIZATION, token))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return String.valueOf((Object) JsonPath.read(json, path));
    }

    @Test
    void sendsInBackground() throws Exception {
        var token = adminToken();
        var id = send(token, customerId(token));
        assertThat(mailSender.sent).isEmpty(); // 提交时不等待 SMTP

        worker.runPending();
        assertThat(mailSender.sent).hasSize(1);
        var mail = mailSender.sent.getFirst();
        assertThat(mail.getRecipients(Message.RecipientType.TO)[0].toString()).isEqualTo("customer1@example.com");
        assertThat(mail.getFrom()[0].toString()).isEqualTo("no-reply@example.com");
        assertThat(mail.getSubject()).isEqualTo("报价单");
        assertThat(mail.getContent().toString()).contains("附上报价");
        assertThat(job(token, id, "$.status")).isEqualTo("succeeded");
        assertThat(job(token, id, "$.message")).isEqualTo("已发送给 customer1@example.com");
    }

    @Test
    void retriesWhenSmtpFails() throws Exception {
        var token = adminToken();
        mailSender.failNext(1);
        var id = send(token, customerId(token));

        worker.runPending();
        assertThat(job(token, id, "$.status")).isEqualTo("queued"); // 稍后重试
        assertThat(mailSender.sent).isEmpty();

        jdbc.sql("update sys.job set run_at = now() where id = cast(:id as uuid)")
                .param("id", id)
                .update();
        worker.runPending();
        assertThat(job(token, id, "$.status")).isEqualTo("succeeded");
        assertThat(job(token, id, "$.attempts")).isEqualTo("2");
        assertThat(mailSender.sent).hasSize(1);
    }

    @Test
    void requiresEditPermissionAndValidatesInput() throws Exception {
        var admin = adminToken();
        var customer = customerId(admin);
        mvc.perform(post("/api/customers/" + customer + "/mail")
                        .header(HttpHeaders.AUTHORIZATION, login("viewer", "viewer123"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"subject\":\"a\",\"text\":\"b\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/customers/" + customer + "/mail")
                        .header(HttpHeaders.AUTHORIZATION, admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"subject\":\"\",\"text\":\"b\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.subject").exists());
    }
}
