package com.sorark.sample.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.raku.system.job.JobWorker;
import com.sorark.sample.ApiTestSupport;
import com.sorark.sample.ai.StubChatModel.ToolCall;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;

/** AI 分析（raku-ai）：对话中的统计图表、报告草稿（后台任务）。用替身模型，不调用外部服务。 */
@TestPropertySource(properties = {"raku.ai.enabled=true", "raku.ai.form-fill.model=fast-model"})
@Import(AiFormFillApiTest.StubModelConfig.class)
@SuppressWarnings("unchecked")
class AiAnalysisApiTest extends ApiTestSupport {

    @Autowired
    StubChatModel model;

    @Autowired
    JobWorker worker;

    String admin;

    @BeforeEach
    void setUp() throws Exception {
        model.reset();
        model.toolCalling = true;
        admin = adminToken();
    }

    private String chat(String question) throws Exception {
        return mvc.perform(post("/api/ai/chat")
                        .header("Authorization", admin)
                        .header("Accept-Language", "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"messages\":[{\"role\":\"user\",\"content\":\"%s\"}]}".formatted(question)))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    @Test
    void chartsComeFromTheDatabase() throws Exception {
        model.toolCalls.add(new ToolCall("customer_statistics", "{\"groupBy\":\"level\"}"));
        model.toolCalls.add(new ToolCall("customer_statistics", "{\"groupBy\":\"status\"}"));
        model.reply = "按等级：\n[[chart:C1]]\n[[chart:C9]]";
        var response = chat("客户的构成？");

        // 只返回回答中出现的图表；数字来自数据库（演示数据 57 件，等级按 key/normal/potential 循环）
        assertThat((List<String>) JsonPath.read(response, "$.charts.C1.categories"))
                .containsExactly("重点客户", "普通客户", "潜在客户");
        assertThat((String) JsonPath.read(response, "$.charts.C1.title")).isEqualTo("客户数 / 按等级");
        assertThat((String) JsonPath.read(response, "$.charts.C1.unit")).isEqualTo("件");
        assertThat((List<Object>) JsonPath.read(response, "$.charts.C1.series[0].values"))
                .extracting(Object::toString)
                .containsExactly("19", "19", "19");
        assertThat((java.util.Map<String, Object>) JsonPath.read(response, "$.charts"))
                .containsOnlyKeys("C1");
        // AI 收到同样的数字和图表 ID
        assertThat(model.toolResults.get(0).getValue())
                .contains("\"chartId\":\"C1\"")
                .contains("[[chart:C1]]")
                .contains("重点客户");
        assertThat(model.toolResults.get(1).getValue())
                .contains("\"chartId\":\"C2\"")
                .contains("已停止");
        // 执行的 SQL 显示在回答下方，不发给 AI
        assertThat((List<String>) JsonPath.read(response, "$.queries[*].query"))
                .hasSize(2)
                .allMatch(q -> q.startsWith("select level as k") || q.startsWith("select status as k"));
        assertThat((String) JsonPath.read(response, "$.queries[0].title")).isEqualTo("客户数 / 按等级");
        assertThat(model.toolResults.get(0).getValue()).doesNotContain("from customer");
    }

    @Test
    void statisticsByMonthAndCreditLimit() throws Exception {
        model.toolCalls.add(new ToolCall(
                "customer_statistics", "{\"groupBy\":\"month\",\"from\":\"2026-01-01\",\"to\":\"2026-01-31\"}"));
        model.toolCalls.add(new ToolCall("customer_statistics", "{\"groupBy\":\"level\",\"metric\":\"creditLimit\"}"));
        model.toolCalls.add(new ToolCall("customer_statistics", "{\"groupBy\":\"name\"}"));
        model.reply = "[[chart:C1]]\n[[chart:C2]]";
        var response = chat("统计");
        // 演示数据每 3 天 1 件，1 月（日本时间）为 1/1 ~ 1/31 的 11 件
        assertThat((List<String>) JsonPath.read(response, "$.charts.C1.categories"))
                .containsExactly("2026-01");
        assertThat(JsonPath.read(response, "$.charts.C1.series[0].values[0]").toString())
                .isEqualTo("11");
        assertThat((String) JsonPath.read(response, "$.charts.C2.unit")).isEqualTo("JPY");
        assertThat(model.toolResults.get(2).getValue()).contains("groupBy must be");
    }

    @Test
    void reportDraftIsWrittenAsBackgroundJob() throws Exception {
        model.toolCalling = false;
        model.reply = "# 客户概况（草稿）\n\n概要……\n\n[[chart:C1]]\n\n[[chart:C9]]\n";
        var submitted = mvc.perform(post("/api/ai/reports/customer.overview")
                        .header("Authorization", admin)
                        .header("Accept-Language", "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"focus\":\"停止的客户\"}"))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.type").value("ai.report"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String id = JsonPath.read(submitted, "$.id");
        assertThat(model.prompts).isEmpty();

        assertThat(worker.runPending()).isEqualTo(1);
        var job = mvc.perform(
                        get("/api/jobs/" + id).header("Authorization", admin).header("Accept-Language", "zh-CN"))
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat((String) JsonPath.read(job, "$.status")).isEqualTo("succeeded");
        assertThat((String) JsonPath.read(job, "$.title")).isEqualTo("AI 报告草稿");
        assertThat((String) JsonPath.read(job, "$.message")).startsWith("已生成报告草稿");
        String fileName = JsonPath.read(job, "$.resultFile.name");
        assertThat(fileName).startsWith("customer-overview-").endsWith(".md");

        // 提示：语言、写作要求、用户的重点、统计数据
        var prompt = model.lastPrompt().getInstructions().get(1).getText();
        assertThat(prompt)
                .contains("<language>zh-CN</language>")
                .contains("sales manager")
                .contains("停止的客户")
                .contains("\"chartId\":\"C4\"")
                .doesNotContain("@example.com");

        // 图表换成表格，未知的图表删除
        var content = new String(
                mvc.perform(get("/api/files/" + JsonPath.read(job, "$.resultFile.id") + "/content")
                                .header("Authorization", admin))
                        .andReturn()
                        .getResponse()
                        .getContentAsByteArray(),
                StandardCharsets.UTF_8);
        assertThat(content)
                .startsWith("# 客户概况（草稿）")
                .contains("**客户数 / 按等级**（件）")
                .contains("| 重点客户 | 19 |")
                .doesNotContain("[[chart:");
    }

    @Test
    void reportRequiresPermissionAndKnownType() throws Exception {
        mvc.perform(post("/api/ai/reports/unknown").header("Authorization", admin))
                .andExpect(status().isNotFound());
        mvc.perform(post("/api/ai/reports/customer.overview")
                        .header("Authorization", login("viewer", "viewer123"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/ai/reports/customer.overview")
                        .header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"focus\":\"" + "x".repeat(501) + "\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/ai/settings").header("Authorization", admin))
                .andExpect(jsonPath("$.report").value(true));
    }
}
