package com.sorark.pms.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import com.sorark.pms.PmsPermissions;
import com.sorark.raku.ai.AiPermissions;
import com.sorark.raku.system.job.JobWorker;
import com.sorark.raku.system.role.Role;
import com.sorark.raku.system.role.RoleRepository;
import com.sorark.raku.system.user.PasswordPolicy;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.raku.system.user.UserStatus;
import jakarta.persistence.EntityManager;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;

/**
 * PMS 的 AI 报告草稿：月度经营报告、売掛金报告、人员报告。作为后台任务执行，数字由系统计算后交给 AI（替身模型），
 * 检查发给 AI 的数据（数字、按权限省略的部分、没有个人信息）、生成的文件和权限。
 */
@TestPropertySource(properties = "raku.ai.enabled=true")
@Import(AiReportsApiTest.StubModelConfig.class)
class AiReportsApiTest extends ApiTestSupport {

    @TestConfiguration
    static class StubModelConfig {
        @Bean
        @Primary
        StubChatModel stubChatModel() {
            return new StubChatModel();
        }
    }

    private static final LocalDate TODAY = LocalDate.now(ZoneId.of("Asia/Tokyo"));

    @Autowired
    StubChatModel model;

    @Autowired
    JobWorker worker;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    EntityManager entityManager;

    @Autowired
    RoleRepository roles;

    @Autowired
    SysUserRepository users;

    @Autowired
    PasswordPolicy passwordPolicy;

    @BeforeEach
    void resetModel() {
        model.reset();
        model.toolCalling = false;
        model.reply = "# 报告（草稿）\n\n概要……\n\n[[chart:C1]]\n";
    }

    /** 提交报告并执行后台任务，返回发给 AI 的提示（含数据） */
    private String run(String token, String type, String params) throws Exception {
        var submitted = mvc.perform(post("/api/ai/reports/" + type)
                        .header("Authorization", token)
                        .header("Accept-Language", "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(params))
                .andExpect(status().isAccepted())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = JsonPath.read(submitted, "$.id");
        assertThat(worker.runPending()).isEqualTo(1);
        var job = mvc.perform(
                        get("/api/jobs/" + id).header("Authorization", token).header("Accept-Language", "zh-CN"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat((String) JsonPath.read(job, "$.status")).as(job).isEqualTo("succeeded");
        lastFileName = JsonPath.read(job, "$.resultFile.name");
        lastFile = new String(
                mvc.perform(get("/api/files/" + JsonPath.read(job, "$.resultFile.id") + "/content")
                                .header("Authorization", token))
                        .andReturn()
                        .getResponse()
                        .getContentAsByteArray(),
                StandardCharsets.UTF_8);
        return model.lastPrompt().getInstructions().get(1).getText();
    }

    String lastFileName;
    String lastFile;

    @Test
    void monthlyReportUsesTheNumbersOfTheMonth() throws Exception {
        var prompt = run(login("keiri", "viewer123"), "pms.monthly", "{\"month\":\"2026-10\",\"focus\":\"回收\"}");
        assertThat(prompt)
                .contains("<language>zh-CN</language>")
                .contains("management meeting")
                .contains("回收")
                .contains("\"month\":\"2026-10\"")
                // 10 月分的请求书：确认 1 件、合计（含税）
                .contains("\"issuedInvoices\":1")
                .contains("\"total\":\"1622500\"")
                // 经理（一般社員的权限也有受注参照）：含受注部分
                .contains("\"sales\":{")
                .contains("\"chartId\":\"C1\"")
                // 6 个月的推移：没有请求的月份也列出（为 0），不让 AI 误以为缺数据
                .contains("\"categories\":[\"2026-05\",\"2026-06\",\"2026-07\",\"2026-08\",\"2026-09\",\"2026-10\"]")
                .contains("not missing data");
        assertThat(lastFileName).isEqualTo("monthly-report-2026-10.md");
        // 图表换成表格
        assertThat(lastFile).startsWith("# 报告（草稿）").doesNotContain("[[chart:");
    }

    @Test
    void monthlyReportOmitsSalesWithoutOrderPermission() throws Exception {
        var role = roles.save(
                new Role("ai-invoice", "请求参照", null, Set.of(AiPermissions.USE, PmsPermissions.INVOICE_VIEW)));
        var user = new SysUser("aiinvoice", passwordPolicy.encode("viewer123"), "请求参照", UserStatus.ACTIVE);
        user.update("请求参照", "aiinvoice@example.com", null, List.of(role.getId()), UserStatus.ACTIVE);
        users.save(user);

        var prompt = run(login("aiinvoice", "viewer123"), "pms.monthly", "{\"month\":\"2026-10\"}");
        // 没有 order:view：受注的数据和图表都不发送（与画面一致）
        assertThat(prompt)
                .contains("\"sales\":null")
                .contains("\"issuedInvoices\":1")
                .doesNotContain("新受注");
    }

    @Test
    void receivableReportListsOverdueInvoices() throws Exception {
        // 10 月分：未入金、支付期限 45 天前
        jdbc.sql("delete from payment_allocation").update();
        jdbc.sql("delete from payment").update();
        jdbc.sql("update invoice set paid_amount = 0, due_date = :due, invoice_date = :due - 30"
                        + " where billing_month = date '2026-10-01'")
                .param("due", TODAY.minusDays(45))
                .update();
        entityManager.clear();

        var prompt = run(login("keiri", "viewer123"), "pms.receivables", "{}");
        assertThat(prompt)
                .contains("accounting manager")
                .contains("\"overdueInvoiceCount\":1")
                .contains("\"daysOverdue\":45")
                .contains("\"customerName\":\"株式会社さくらシステムズ\"")
                .contains("\"overdue60\":\"1622500\"")
                // 请求先的联系人（姓名）不放进数据
                .doesNotContain("桜井");
        assertThat(lastFileName).startsWith("receivables-report-");
    }

    @Test
    void staffingReportHasCountsOnly() throws Exception {
        var prompt = run(login("hr", "viewer123"), "pms.staffing", "{}");
        assertThat(prompt)
                .contains("staffing report")
                .contains("\"headcount\":")
                .contains("\"chartId\":\"C4\"") // 入社・退职
                .contains("株式会社テックパートナーズ"); // BP 的所属会社（公司名）
        // 没有个人信息：社员的姓名不在数据里
        assertThat(prompt).doesNotContain("鈴木 一郎").doesNotContain("佐藤 花子").doesNotContain("@example.com");
    }

    @Test
    void reportsRequireThePermissionOfTheirData() throws Exception {
        var member = login("member", "viewer123");
        // 一般社员：没有请求书、社员的参照权限
        for (var type : List.of("pms.monthly", "pms.receivables", "pms.staffing"))
            mvc.perform(post("/api/ai/reports/" + type)
                            .header("Authorization", member)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{}"))
                    .andExpect(status().isForbidden());
        // 人事：人员报告可以，请求相关不可以
        var hr = login("hr", "viewer123");
        mvc.perform(post("/api/ai/reports/pms.monthly")
                        .header("Authorization", hr)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());
        // 不合法的月份
        mvc.perform(post("/api/ai/reports/pms.monthly")
                        .header("Authorization", login("keiri", "viewer123"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"month\":\"2026/10\"}"))
                .andExpect(status().isBadRequest());
    }
}
