package com.sorark.sample.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.raku.core.error.ApiException;
import com.sorark.raku.system.file.FileService;
import com.sorark.raku.system.job.JobWorker;
import com.sorark.raku.system.mail.MailRequest;
import com.sorark.raku.system.mail.MailService;
import com.sorark.sample.ApiTestSupport;
import com.sorark.sample.RecordingMailSender;
import jakarta.mail.Message;
import jakarta.mail.internet.MimeMultipart;
import jakarta.mail.internet.MimeUtility;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;

/** 框架 raku-system 的发送邮件（MailService：作为后台任务发送，失败重试）。 */
class MailApiTest extends ApiTestSupport {

    @Autowired
    RecordingMailSender mailSender;

    @Autowired
    JobWorker worker;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    MailService mail;

    @Autowired
    FileService files;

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

    private String upload(String token, String name, byte[] content) throws Exception {
        var json = mvc.perform(multipart("/api/files")
                        .file(new MockMultipartFile("file", name, "application/pdf", content))
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(json, "$.id");
    }

    @Test
    void sendsAttachmentsFromFileStorage() throws Exception {
        var token = adminToken();
        var customer = customerId(token);
        var fileId = upload(token, "見積書.pdf", "%PDF-1.4 test".getBytes(StandardCharsets.UTF_8));
        mvc.perform(post("/api/customers/" + customer + "/mail")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"subject\":\"見積書\",\"text\":\"添付します\",\"attachmentIds\":[\"%s\"]}"
                                .formatted(fileId)))
                .andExpect(status().isAccepted());

        worker.runPending();
        assertThat(mailSender.sent).hasSize(1);
        var multipart = (MimeMultipart) mailSender.sent.getFirst().getContent();
        assertThat(multipart.getCount()).isEqualTo(2);
        assertThat(multipart.getBodyPart(0).getContent().toString()).contains("添付します");
        var attachment = multipart.getBodyPart(1);
        assertThat(MimeUtility.decodeText(attachment.getFileName())).isEqualTo("見積書.pdf");
        assertThat(attachment.getContentType()).startsWith("application/pdf");
        assertThat(attachment.getInputStream().readAllBytes())
                .asString(StandardCharsets.UTF_8)
                .isEqualTo("%PDF-1.4 test");

        // 指定した附件名
        mail.send(MailRequest.of("a@example.com", "s", "t").attach(UUID.fromString(fileId), "請求書_S2026-0001.pdf"));
        worker.runPending();
        var renamed = ((MimeMultipart) mailSender.sent.get(1).getContent()).getBodyPart(1);
        assertThat(MimeUtility.decodeText(renamed.getFileName())).isEqualTo("請求書_S2026-0001.pdf");
    }

    @Test
    void rejectsMissingOrTooLargeAttachments() throws Exception {
        var token = adminToken();
        var customer = customerId(token);
        mvc.perform(post("/api/customers/" + customer + "/mail")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"subject\":\"a\",\"text\":\"b\",\"attachmentIds\":[\"%s\"]}"
                                .formatted(UUID.randomUUID())))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.attachmentIds").exists());
        assertThatThrownBy(() ->
                        mail.send(MailRequest.of("a@example.com", "s", "t").attach(UUID.randomUUID())))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("error.fileNotFound");

        // 合计 10MB（默认上限）を超える
        var big = new byte[6 * 1024 * 1024];
        var a = files.store("a.bin", new ByteArrayInputStream(big), big.length, null);
        var b = files.store("b.bin", new ByteArrayInputStream(big), big.length, null);
        assertThatThrownBy(() -> mail.send(
                        MailRequest.of("a@example.com", "s", "t").attach(a.id()).attach(b.id())))
                .isInstanceOf(ApiException.class)
                .hasMessageContaining("error.mailAttachmentTooLarge");
        assertThat(mail.send(MailRequest.of("a@example.com", "s", "t").attach(a.id())))
                .isNotNull();
    }
}
