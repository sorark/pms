package com.sorark.pms.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import com.sorark.pms.ai.StubChatModel.ToolCall;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

/**
 * PMS 的 AI 助手：用替身模型验证各工具的权限、结果的内容、个人信息不发送（姓名为代号）、统计图表，不调用外部服务。
 * 工具通过聊天接口调用，与真实使用时完全相同（权限过滤、结果转换）。
 */
@TestPropertySource(properties = "raku.ai.enabled=true")
@Import(AiAssistantApiTest.StubModelConfig.class)
class AiAssistantApiTest extends ApiTestSupport {

    @TestConfiguration
    static class StubModelConfig {
        @Bean
        @Primary
        StubChatModel stubChatModel() {
            return new StubChatModel();
        }
    }

    /** 姓名的代号 */
    static final Pattern TOKEN = Pattern.compile("\\[\\[P:[0-9a-f]{8}]]");

    @Autowired
    StubChatModel model;

    @BeforeEach
    void resetModel() {
        model.reset();
        model.toolCalling = true;
        model.reply = "OK";
    }

    private ResultActions chat(String token, String question) throws Exception {
        return mvc.perform(post("/api/ai/chat")
                .header("Authorization", token)
                .header("Accept-Language", "zh-CN")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"messages\":[{\"role\":\"user\",\"content\":\"%s\"}],\"screens\":[]}".formatted(question)));
    }

    /** 调用一个工具，返回发给 AI 的结果（JSON） */
    private String call(String token, String tool, String args) throws Exception {
        model.toolCalls.clear();
        model.toolResults.clear();
        model.toolCalls.add(new ToolCall(tool, args));
        chat(token, "q").andExpect(status().isOk());
        return model.lastToolResult();
    }

    private List<String> offeredTools() {
        return StubChatModel.toolCallbacks(model.lastPrompt()).stream()
                .map(c -> c.getToolDefinition().name())
                .toList();
    }

    @Test
    void toolsOfferedFollowThePermissionsOfTheUser() throws Exception {
        // 一般社员（权限：取引先・受注の参照 + AI）
        chat(login("member", "viewer123"), "hi").andExpect(status().isOk());
        assertThat(offeredTools())
                .contains(
                        "search_partners", "search_orders", "order_statistics", "list_organization", "search_approvals")
                .doesNotContain(
                        "search_employees",
                        "headcount_statistics",
                        "search_invoices",
                        "invoice_statistics",
                        "search_payments",
                        "receivable_summary",
                        "profit_statistics");

        // 経理：社員・请求书・入金・売掛金
        chat(login("keiri", "viewer123"), "hi").andExpect(status().isOk());
        assertThat(offeredTools())
                .contains(
                        "search_employees",
                        "headcount_statistics",
                        "search_invoices",
                        "invoice_statistics",
                        "search_payments",
                        "receivable_summary",
                        "profit_statistics");

        // 管理员：全部
        chat(adminToken(), "hi").andExpect(status().isOk());
        assertThat(offeredTools()).hasSizeGreaterThanOrEqualTo(11);
    }

    @Test
    void partnersAreFoundByCodeAndTheAccountManagerIsATokenWithoutContactDetails() throws Exception {
        var admin = adminToken();
        var result = call(admin, "search_partners", "{\"keyword\":\"さくら\"}");
        assertThat((Integer) JsonPath.read(result, "$.total")).isEqualTo(1);
        assertThat((String) JsonPath.read(result, "$.rows[0].code")).isEqualTo("T001");
        assertThat((String) JsonPath.read(result, "$.rows[0].name")).isEqualTo("株式会社さくらシステムズ");
        assertThat((String) JsonPath.read(result, "$.rows[0].link")).startsWith("/partners/");
        // 自社担当是社员的姓名：只发代号；地址・电话・联系人不放进结果
        assertThat((String) JsonPath.read(result, "$.rows[0].ownerName")).matches(TOKEN);
        assertThat(result).doesNotContain("phone").doesNotContain("address").doesNotContain("contact");

        // 用编码筛选
        assertThat((Integer) JsonPath.read(call(admin, "search_partners", "{\"type\":\"supplier\"}"), "$.total"))
                .isPositive();
        // 未知的编码：告诉 AI 是哪个编码有问题（工具不抛到外面）
        var error = call(admin, "search_employees", "{\"deptCode\":\"NOPE\"}");
        assertThat(error).contains("Unknown department code: NOPE");
    }

    @Test
    void employeesDoNotIncludePersonalDataAndNamesAreTokens() throws Exception {
        var result =
                call(login("keiri", "viewer123"), "search_employees", "{\"type\":\"regular\",\"status\":\"active\"}");
        assertThat((Integer) JsonPath.read(result, "$.total")).isPositive();
        assertThat((String) JsonPath.read(result, "$.rows[0].name")).matches(TOKEN);
        // 性别、出生年月日、邮箱、电话、住址、登录账号等不在结果里
        assertThat(result)
                .doesNotContain("gender")
                .doesNotContain("birth")
                .doesNotContain("email")
                .doesNotContain("phone")
                .doesNotContain("address")
                .doesNotContain("username")
                .doesNotContain("@example.com");
        assertThat((String) JsonPath.read(result, "$.rows[0].code")).startsWith("E");
    }

    @Test
    void ordersWithLinesHaveStaffNamesAsTokens() throws Exception {
        var admin = adminToken();
        var list = call(admin, "search_orders", "{\"keyword\":\"基幹システム\",\"status\":\"ordered\"}");
        assertThat((Integer) JsonPath.read(list, "$.total")).isPositive();
        assertThat((String) JsonPath.read(list, "$.rows[0].ownerName")).matches(TOKEN);
        String number = JsonPath.read(list, "$.rows[0].number");
        assertThat(number).matches("J\\d{4}-\\d{4}");

        var detail = call(admin, "search_orders", "{\"number\":\"" + number + "\"}");
        assertThat((Integer) JsonPath.read(detail, "$.lines.length()")).isPositive();
        assertThat((String) JsonPath.read(detail, "$.lines[0].item")).isNotBlank();
        // 金额是字符串
        assertThat((String) JsonPath.read(detail, "$.rows[0].amount")).matches("\\d+");
    }

    @Test
    void invoicesPaymentsAndReceivablesForAccounting() throws Exception {
        var keiri = login("keiri", "viewer123");
        var invoices = call(keiri, "search_invoices", "{\"status\":\"issued\"}");
        assertThat((Integer) JsonPath.read(invoices, "$.total")).isPositive();
        String number = JsonPath.read(invoices, "$.rows[0].number");
        // 请求先的联系人（姓名）不放进结果
        assertThat(invoices).doesNotContain("contact").doesNotContain("billTo");

        var detail = call(keiri, "search_invoices", "{\"number\":\"" + number + "\"}");
        assertThat((Integer) JsonPath.read(detail, "$.lines.length()")).isPositive();
        assertThat((Integer) JsonPath.read(detail, "$.payments.length()")).isPositive();

        var payments = call(keiri, "search_payments", "{}");
        assertThat((Integer) JsonPath.read(payments, "$.total")).isPositive();
        assertThat((String) JsonPath.read(payments, "$.rows[0].allocations[0].invoiceNumber"))
                .isEqualTo(number);

        // 演示数据的请求书都已入金：没有売掛金
        var receivables = call(keiri, "receivable_summary", "{}");
        assertThat((Integer) JsonPath.read(receivables, "$.customers")).isZero();
        assertThat(receivables).contains("\"asOf\":");
    }

    @Test
    void statisticsAreChartsWithNumbersFromTheDatabase() throws Exception {
        var admin = adminToken();
        model.toolCalls.add(new ToolCall("order_statistics", "{\"groupBy\":\"status\"}"));
        model.reply = "受注按状态：[[chart:C1]]";
        chat(admin, "q")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.charts.C1.title").value("受注件数 / 按状态"))
                .andExpect(jsonPath("$.charts.C1.unit").value("件"))
                // 固定的分类按定义的顺序，没有数据的为 0
                .andExpect(jsonPath("$.charts.C1.categories[0]").value("预计"))
                .andExpect(jsonPath("$.charts.C1.categories.length()").value(5));

        // 数字合计 = 受注总数（演示数据 6 件）
        var counts = call(admin, "order_statistics", "{\"groupBy\":\"status\"}");
        assertThat(counts).contains("C1");
        assertThat(counts).contains("\"values\"");

        // 受注金额按契约形态；请求书按月；社员按种别
        // 日元没有小数：金额按币种统一位数
        var amounts = call(admin, "order_statistics", "{\"groupBy\":\"contractType\",\"metric\":\"amount\"}");
        assertThat(amounts).contains("C1").contains("22500000").doesNotContain("22500000.00");
        assertThat(call(admin, "invoice_statistics", "{\"groupBy\":\"month\"}")).contains("2026-10");
        assertThat(call(admin, "headcount_statistics", "{\"groupBy\":\"dept\"}"))
                .contains("C1");
        // 月度粗利：売上・原価・粗利の 3 系列（10 月の粗利 327,800）
        assertThat(call(admin, "profit_statistics", "{\"from\":\"2026-09-01\",\"to\":\"2026-12-01\"}"))
                .contains("C1")
                .contains("327800");
        assertThat(call(admin, "profit_statistics", "{\"groupBy\":\"dept\",\"deptCode\":\"NOPE\"}"))
                .contains("NOPE");
        // 不合法的分组：告诉 AI 可选的值
        assertThat(call(admin, "order_statistics", "{\"groupBy\":\"nope\"}")).contains("groupBy must be");
    }

    @Test
    void organizationIsAvailableToEveryone() throws Exception {
        var result = call(login("member", "viewer123"), "list_organization", "{}");
        assertThat((Integer) JsonPath.read(result, "$.departments.length()")).isPositive();
        assertThat(result).contains("\"parentCode\"");
        assertThat((Integer) JsonPath.read(result, "$.positions.length()")).isPositive();
    }
}
