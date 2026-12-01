package com.sorark.sample.system;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.endsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.raku.system.job.JobService;
import com.sorark.raku.system.job.JobStore;
import com.sorark.raku.system.job.JobWorker;
import com.sorark.sample.ApiTestSupport;
import com.sorark.sample.TestJobs;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

class JobApiTest extends ApiTestSupport {

    @Autowired
    JobWorker worker;

    @Autowired
    JobService jobs;

    @Autowired
    JobStore store;

    @Autowired
    JdbcClient jdbc;

    private String submit(String token, String url, String body) throws Exception {
        var json = mvc.perform(post(url)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("queued"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(json, "$.id");
    }

    private String job(String token, String id) throws Exception {
        return mvc.perform(get("/api/jobs/" + id)
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "zh-CN"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    private String download(String token, String fileId) throws Exception {
        return new String(
                mvc.perform(get("/api/files/" + fileId + "/content").header(HttpHeaders.AUTHORIZATION, token))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsByteArray(),
                StandardCharsets.UTF_8);
    }

    @Test
    void exportRunsInBackgroundAndProducesCsv() throws Exception {
        var token = adminToken();
        var id = submit(token, "/api/customers/export", "{\"level\":\"key\"}");

        // 提交后在任务中心可见（未结束 1 件）
        mvc.perform(get("/api/jobs/recent").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.active").value(1))
                .andExpect(jsonPath("$.list[0].id").value(id));

        assertThat(worker.runPending()).isEqualTo(1);

        var json = job(token, id);
        assertThat((String) JsonPath.read(json, "$.status")).isEqualTo("succeeded");
        assertThat((Integer) JsonPath.read(json, "$.progress")).isEqualTo(100);
        assertThat((String) JsonPath.read(json, "$.title")).isEqualTo("客户导出");
        assertThat((String) JsonPath.read(json, "$.createdByName")).isNotBlank();
        String fileName = JsonPath.read(json, "$.resultFile.name");
        assertThat(fileName).startsWith("customers-").endsWith(".csv");

        // 内容：BOM + 中文表头（提交时的语言）+ 只有重点客户
        var csv = download(token, JsonPath.read(json, "$.resultFile.id"));
        assertThat(csv).startsWith("﻿名称,邮箱,等级,状态,信用额度,币种,最后更新,更新人\r\n");
        var lines = csv.strip().split("\r\n");
        assertThat(lines.length).isGreaterThan(1);
        for (var i = 1; i < lines.length; i++)
            assertThat(lines[i].split(",")[2]).isEqualTo("key");
        assertThat((String) JsonPath.read(json, "$.message")).isEqualTo("已导出 " + (lines.length - 1) + " 件客户");

        mvc.perform(get("/api/jobs/recent").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.active").value(0));
    }

    @Test
    void importCreatesValidRowsAndReportsErrors() throws Exception {
        var token = adminToken();
        var content = """
                名称,邮箱,等级,状态,信用额度
                导入客户A,import-a@example.com,key,active,"1,000"
                导入客户B,customer1@example.com,normal,active,
                导入客户C,import-c@example.com,vip,active,
                X,bad-email,normal,active,
                """;
        var upload = mvc.perform(multipart("/api/files")
                        .file(new MockMultipartFile(
                                "file", "customers.csv", "text/csv", content.getBytes(StandardCharsets.UTF_8)))
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isCreated())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String fileId = JsonPath.read(upload, "$.id");

        var id = submit(token, "/api/customers/import", "{\"fileId\":\"" + fileId + "\"}");
        worker.runPending();

        var json = job(token, id);
        assertThat((String) JsonPath.read(json, "$.status")).isEqualTo("succeeded");
        assertThat((String) JsonPath.read(json, "$.message")).isEqualTo("成功 1 件，失败 3 件");

        // 错误明细：行号 + 已翻译的错误信息
        var errors = download(token, JsonPath.read(json, "$.resultFile.id"));
        assertThat(errors).contains("行号,错误").contains("3,邮箱已存在").contains("4,等级或状态不正确");
        assertThat(errors).containsPattern("5,.*名称: ").containsPattern("5,.*邮箱: ");

        // 登录的客户：创建人是提交任务的用户
        mvc.perform(get("/api/customers")
                        .param("keyword", "import-a@example.com")
                        .header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.list[0].creditLimit").value("1000"))
                .andExpect(jsonPath("$.list[0].createdByName").value("管理员"));
    }

    @Test
    void importRequiresEditPermission() throws Exception {
        mvc.perform(post("/api/customers/import")
                        .header(HttpHeaders.AUTHORIZATION, login("viewer", "viewer123"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"fileId\":\"" + UUID.randomUUID() + "\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void onlyOwnJobsAreVisibleWithoutPermission() throws Exception {
        var admin = adminToken();
        var viewer = login("viewer", "viewer123");
        var id = submit(admin, "/api/customers/export", "{}");

        // 他人的任务：与不存在相同
        mvc.perform(get("/api/jobs/" + id).header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isNotFound());
        mvc.perform(post("/api/jobs/" + id + "/cancel").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/jobs").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(jsonPath("$.total").value(0));
        mvc.perform(get("/api/jobs").param("all", "true").header(HttpHeaders.AUTHORIZATION, viewer))
                .andExpect(status().isForbidden());

        // 有 system:job:view 时可查看所有人的任务
        mvc.perform(get("/api/jobs").param("all", "true").header(HttpHeaders.AUTHORIZATION, admin))
                .andExpect(jsonPath("$.list[0].id").value(id));
    }

    @Test
    void cancelQueuedJob() throws Exception {
        var token = adminToken();
        var id = submit(token, "/api/customers/export", "{}");
        mvc.perform(post("/api/jobs/" + id + "/cancel").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("cancelled"));
        assertThat(worker.runPending()).isZero();
        // 已结束的任务不能再取消
        mvc.perform(post("/api/jobs/" + id + "/cancel").header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.jobNotCancellable"));
    }

    @Test
    void cancelWhileRunning() throws Exception {
        var id = submitAsAdmin("test.cancelWhileRunning");
        worker.runPending();
        var json = job(adminToken(), id.toString());
        assertThat((String) JsonPath.read(json, "$.status")).isEqualTo("cancelled");
        assertThat((Integer) JsonPath.read(json, "$.progress")).isEqualTo(30);
    }

    @Test
    void unexpectedErrorsAreRetriedThenFail() throws Exception {
        var token = adminToken();
        var id = submitAsAdmin("test.fail");

        // 第 1 次失败：延后重新排队
        worker.runPending();
        var json = job(token, id.toString());
        assertThat((String) JsonPath.read(json, "$.status")).isEqualTo("queued");
        assertThat((Integer) JsonPath.read(json, "$.attempts")).isEqualTo(1);
        assertThat(worker.runPending()).isZero(); // 还没到重试时刻

        // 到时刻后第 2 次也失败：结束，显示通用错误信息（不暴露异常内容）
        jdbc.sql("update sys.job set run_at = now() where id = :id")
                .param("id", id)
                .update();
        worker.runPending();
        json = job(token, id.toString());
        assertThat((String) JsonPath.read(json, "$.status")).isEqualTo("failed");
        assertThat((Integer) JsonPath.read(json, "$.attempts")).isEqualTo(2);
        assertThat((String) JsonPath.read(json, "$.errorMessage")).isEqualTo("处理中发生错误，请联系管理员");
    }

    @Test
    void staleRunningJobsAreRecovered() {
        var retry = submitAsAdmin("test.fail");
        var last = submitAsAdmin("test.fail");
        // 模拟执行中的服务器宕机：心跳停止
        jdbc.sql("""
                        update sys.job set status = 'RUNNING', heartbeat_at = now() - interval '10 minutes',
                               attempts = case when id = :last then max_attempts else 1 end
                         where id in (:ids)
                        """)
                .param("last", last)
                .param("ids", java.util.List.of(retry, last))
                .update();
        assertThat(store.recoverStale(Duration.ofMinutes(5), "error.jobInterrupted", "interrupted"))
                .isEqualTo(2);
        assertThat(jobStatus(retry)).isEqualTo("QUEUED"); // 还能重试
        assertThat(jobStatus(last)).isEqualTo("FAILED");
    }

    @Test
    void scheduledJobIsEnqueuedOncePerFireTime() {
        var at = Instant.parse("2026-01-01T17:00:00Z");
        jobs.enqueueScheduled("customer.dailySummary", at);
        jobs.enqueueScheduled("customer.dailySummary", at); // 另一台服务器同时触发
        var count = jdbc.sql("select count(*) from sys.job where type = 'customer.dailySummary'")
                .query(Long.class)
                .single();
        assertThat(count).isEqualTo(1);

        worker.runPending();
        var row = jdbc.sql("select status, message, created_by from sys.job where type = 'customer.dailySummary'")
                .query((rs, i) -> new String[] {rs.getString(1), rs.getString(2), rs.getString(3)})
                .single();
        assertThat(row[0]).isEqualTo("SUCCEEDED");
        assertThat(row[1]).matches(".*\\d+.*\\d+.*");
        assertThat(row[2]).isNull(); // 以系统身份执行
    }

    @Test
    void submitterLocaleIsUsedForResults() throws Exception {
        var token = adminToken();
        var json = mvc.perform(post("/api/customers/export")
                        .header(HttpHeaders.AUTHORIZATION, token)
                        .header(HttpHeaders.ACCEPT_LANGUAGE, "ja")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(jsonPath("$.title").value("顧客エクスポート"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        worker.runPending();
        mvc.perform(get("/api/jobs/" + JsonPath.read(json, "$.id")).header(HttpHeaders.AUTHORIZATION, token))
                .andExpect(jsonPath("$.message").value(endsWith("件の顧客をエクスポートしました")));
    }

    private UUID submitAsAdmin(String type) {
        var adminId = jdbc.sql("select id from sys.app_user where username = 'admin'")
                .query(UUID.class)
                .single();
        var previous = SecurityContextHolder.getContext();
        try {
            var ctx = SecurityContextHolder.createEmptyContext();
            ctx.setAuthentication(
                    UsernamePasswordAuthenticationToken.authenticated(adminId.toString(), null, java.util.List.of()));
            SecurityContextHolder.setContext(ctx);
            LocaleContextHolder.setLocale(Locale.SIMPLIFIED_CHINESE); // 请求外提交：语言取 LocaleContextHolder
            return UUID.fromString(
                    jobs.submit(type, new TestJobs.Params("x")).id().toString());
        } finally {
            LocaleContextHolder.resetLocaleContext();
            SecurityContextHolder.setContext(previous);
        }
    }

    private String jobStatus(UUID id) {
        return jdbc.sql("select status from sys.job where id = :id")
                .param("id", id)
                .query(String.class)
                .single();
    }
}
