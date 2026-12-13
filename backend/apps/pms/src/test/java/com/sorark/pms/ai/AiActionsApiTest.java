package com.sorark.pms.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.pms.ApiTestSupport;
import com.sorark.pms.ai.StubChatModel.ToolCall;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

/**
 * PMS 的 AI 修改提案：AI 只生成提案，用户确认后才通过业务 Service 执行；只有有权限的人能得到和执行提案。
 * 用替身模型验证提案的内容、确认后的执行结果、乐观锁冲突、权限（提供给 AI 的工具、直接调用执行接口）。
 */
@TestPropertySource(properties = "raku.ai.enabled=true")
@Import(AiActionsApiTest.StubModelConfig.class)
@SuppressWarnings("unchecked")
class AiActionsApiTest extends ApiTestSupport {

    @TestConfiguration
    static class StubModelConfig {
        @Bean
        @Primary
        StubChatModel stubChatModel() {
            return new StubChatModel();
        }
    }

    @Autowired
    StubChatModel model;

    @Autowired
    JsonMapper json;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    jakarta.persistence.EntityManager entityManager;

    String admin;

    @BeforeEach
    void setUp() throws Exception {
        model.reset();
        model.toolCalling = true;
        model.reply = "请确认";
        admin = adminToken();
    }

    // ---------- 辅助 ----------

    private UUID id(String table, String column, String value) {
        return jdbc.sql("select id from " + table + " where " + column + " = :v and deleted_at is null")
                .param("v", value)
                .query(UUID.class)
                .single();
    }

    /** 条件（SQL）で ID を取る（日付列など） */
    private UUID idWhere(String table, String where) {
        return jdbc.sql("select id from " + table + " where " + where + " and deleted_at is null")
                .query(UUID.class)
                .single();
    }

    /** AI 调用提案工具，返回聊天响应（含提案） */
    private String propose(String token, String tool, String args) throws Exception {
        model.toolCalls.clear();
        model.toolResults.clear();
        model.toolCalls.add(new ToolCall(tool, args));
        return mvc.perform(post("/api/ai/chat")
                        .header("Authorization", token)
                        .header("Accept-Language", "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"messages\":[{\"role\":\"user\",\"content\":\"改一下\"}],\"screens\":[]}"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
    }

    private ResultActions execute(String token, String action, Object params) throws Exception {
        return mvc.perform(post("/api/ai/actions/" + action)
                .header("Authorization", token)
                .header("Accept-Language", "zh-CN")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(params)));
    }

    private static Map<String, Object> paramsOf(String response) {
        return JsonPath.read(response, "$.proposals[0].params");
    }

    /** 提案中某个项目的「修改后」 */
    private static String afterOf(String response, String label) {
        return ((List<String>) JsonPath.read(response, "$.proposals[0].changes[?(@.label=='" + label + "')].after"))
                .getFirst();
    }

    private List<String> offered() {
        return StubChatModel.toolCallbacks(model.lastPrompt()).stream()
                .map(c -> c.getToolDefinition().name())
                .toList();
    }

    /** GET して JSONPath の値を取る */
    private String read(String url, String path) throws Exception {
        return JsonPath.read(
                mvc.perform(get(url).header("Authorization", admin))
                        .andReturn()
                        .getResponse()
                        .getContentAsString(),
                path);
    }

    // ---------- 权限 ----------

    @Test
    void actionsAreOfferedOnlyToUsersWithTheEditPermission() throws Exception {
        // 一般社员：只能查询，没有任何修改提案
        propose(login("member", "viewer123"), "list_organization", "{}");
        assertThat(offered()).contains("search_orders").doesNotContainAnyElementsOf(allActions());

        // 人事：只有社员的所属变更
        propose(login("hr", "viewer123"), "list_organization", "{}");
        assertThat(offered()).contains("update_employee_assignment").doesNotContain("update_order", "register_payment");

        // 経理：入金登记、请求书的确认申请与取消；财务经理部的权限规则也给取引先的编辑
        propose(login("keiri", "viewer123"), "list_organization", "{}");
        assertThat(offered())
                .contains(
                        "register_payment",
                        "request_invoice_issue",
                        "cancel_invoice",
                        "update_partner",
                        "create_partner")
                .doesNotContain("update_order", "create_order", "update_employee_assignment");

        // 事业部长：取引先、受注、请求书的确认申请
        propose(login("bucho", "viewer123"), "list_organization", "{}");
        assertThat(offered())
                .contains("update_partner", "create_partner", "update_order", "create_order", "request_invoice_issue")
                .doesNotContain("cancel_invoice", "register_payment");

        // 管理员：全部
        propose(admin, "list_organization", "{}");
        assertThat(offered()).containsAll(allActions());
    }

    private static List<String> allActions() {
        return List.of(
                "update_partner",
                "create_partner",
                "update_order",
                "create_order",
                "register_payment",
                "update_employee_assignment",
                "request_invoice_issue",
                "cancel_invoice");
    }

    @Test
    void executingWithoutPermissionIsForbiddenAndChangesNothing() throws Exception {
        var partner = id("partner", "code", "T001");
        var params = Map.of("id", partner, "status", "stopped", "version", 0);
        // member 没有 partner:edit：直接调用执行接口也不行
        execute(login("member", "viewer123"), "update_partner", params).andExpect(status().isForbidden());
        execute(login("hr", "viewer123"), "update_partner", params).andExpect(status().isForbidden());
        assertThat(read("/api/partners/" + partner, "$.status")).isEqualTo("active");
        // 没有对应的提案
        execute(admin, "no_such_action", params).andExpect(status().isNotFound());
    }

    // ---------- 取引先 ----------

    @Test
    void updatePartnerProposesThenExecutesAfterConfirmation() throws Exception {
        var partner = id("partner", "code", "T001");
        var response = propose(
                login("bucho", "viewer123"),
                "update_partner",
                "{\"id\":\"%s\",\"status\":\"stopped\",\"paymentDay\":15,\"version\":999}".formatted(partner));

        assertThat((String) JsonPath.read(response, "$.proposals[0].title")).isEqualTo("修改取引先「株式会社さくらシステムズ」");
        assertThat((List<String>) JsonPath.read(response, "$.proposals[0].changes[*].label"))
                .containsExactly("状态", "支付日");
        assertThat((String) JsonPath.read(response, "$.proposals[0].changes[0].before"))
                .isEqualTo("交易中");
        assertThat((String) JsonPath.read(response, "$.proposals[0].changes[0].after"))
                .isEqualTo("交易停止");
        // 变更内容只给用户：AI 只知道改了哪些项目；version 不给 AI 看
        assertThat(model.lastToolResult()).doesNotContain("さくら").doesNotContain("交易中");
        assertThat(StubChatModel.toolCallbacks(model.lastPrompt()).stream()
                        .filter(c -> c.getToolDefinition().name().equals("update_partner"))
                        .findFirst()
                        .orElseThrow()
                        .getToolDefinition()
                        .inputSchema())
                .contains("\"status\"")
                .doesNotContain("version");
        // 确认前没有修改
        assertThat(read("/api/partners/" + partner, "$.status")).isEqualTo("active");

        var params = paramsOf(response);
        execute(login("bucho", "viewer123"), "update_partner", params)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("已更新取引先「株式会社さくらシステムズ」"));
        assertThat(read("/api/partners/" + partner, "$.status")).isEqualTo("stopped");
        assertThat((Integer) JsonPath.read(
                        mvc.perform(get("/api/partners/" + partner).header("Authorization", admin))
                                .andReturn()
                                .getResponse()
                                .getContentAsString(),
                        "$.paymentDay"))
                .isEqualTo(15);
        // 同一提案再次执行：数据已变（版本不同），409
        execute(login("bucho", "viewer123"), "update_partner", params)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
    }

    @Test
    void updatePartnerReportsProblemsToTheAiInsteadOfProposing() throws Exception {
        var partner = id("partner", "code", "T001");
        var bucho = login("bucho", "viewer123");
        // 没有变化
        propose(bucho, "update_partner", "{\"id\":\"%s\",\"status\":\"active\"}".formatted(partner));
        assertThat(model.lastToolResult()).contains("Nothing would change");
        // 不合法的值、不存在的编码
        propose(bucho, "update_partner", "{\"id\":\"%s\",\"status\":\"gone\"}".formatted(partner));
        assertThat(model.lastToolResult()).contains("status must be one of: active, stopped");
        propose(bucho, "update_partner", "{\"id\":\"%s\",\"ownerCode\":\"E9999\"}".formatted(partner));
        assertThat(model.lastToolResult()).contains("Unknown employee code: E9999");
    }

    @Test
    void createPartnerAssignsTheCodeAndRecordsTheAudit() throws Exception {
        var bucho = login("bucho", "viewer123");
        var response = propose(
                bucho,
                "create_partner",
                "{\"name\":\"株式会社テスト商事\",\"nameKana\":\"カブシキガイシャテストショウジ\",\"customer\":true,"
                        + "\"closingDay\":31,\"paymentMonth\":1,\"paymentDay\":31,\"ownerCode\":\"E0003\"}");
        assertThat((String) JsonPath.read(response, "$.proposals[0].title")).isEqualTo("新建取引先「株式会社テスト商事」");
        assertThat((List<String>) JsonPath.read(response, "$.proposals[0].changes[*].label"))
                .contains("名称", "顾客", "自社担当");
        assertThat(jdbc.sql("select count(*) from partner where name = '株式会社テスト商事'")
                        .query(Integer.class)
                        .single())
                .isZero();

        execute(bucho, "create_partner", paramsOf(response))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.startsWith("已创建取引先「株式会社テスト商事」（T")));
        var code = jdbc.sql("select code from partner where name = '株式会社テスト商事'")
                .query(String.class)
                .single();
        assertThat(code).matches("T\\d{3}");

        // 缺少必填项：转告 AI
        propose(bucho, "create_partner", "{\"name\":\"X\"}");
        assertThat(model.lastToolResult()).contains("nameKana is required");
        // 参数在确认后才发现不合法（来自前端的参数不能信任）：400
        execute(
                        bucho,
                        "create_partner",
                        Map.of(
                                "name",
                                "株式会社テスト",
                                "nameKana",
                                "カブシキガイシャテスト",
                                "closingDay",
                                99,
                                "paymentMonth",
                                1,
                                "paymentDay",
                                31))
                .andExpect(status().isBadRequest());
    }

    // ---------- 受注 ----------

    @Test
    void updateOrderChangesOnlyTheHeaderAndKeepsTheLines() throws Exception {
        var order = id("sales_order", "title", "データ分析基盤構築"); // 见込み
        var linesBefore = (Integer) JsonPath.read(
                mvc.perform(get("/api/orders/" + order).header("Authorization", admin))
                        .andReturn()
                        .getResponse()
                        .getContentAsString(),
                "$.lines.length()");
        var bucho = login("bucho", "viewer123");

        // 受注日が必須：AI に伝える
        propose(bucho, "update_order", "{\"id\":\"%s\",\"status\":\"ordered\"}".formatted(order));
        assertThat(model.lastToolResult()).contains("orderDate is required");

        var response = propose(
                bucho,
                "update_order",
                "{\"id\":\"%s\",\"status\":\"ordered\",\"orderDate\":\"2026-12-01\",\"ownerCode\":\"E0004\"}"
                        .formatted(order));
        assertThat((List<String>) JsonPath.read(response, "$.proposals[0].changes[*].label"))
                .containsExactly("状态", "受注日", "营业担当");
        assertThat((String) JsonPath.read(response, "$.proposals[0].changes[0].after"))
                .isEqualTo("已受注");
        assertThat(read("/api/orders/" + order, "$.status")).isEqualTo("prospect");

        execute(bucho, "update_order", paramsOf(response))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.startsWith("已更新受注 J")));
        assertThat(read("/api/orders/" + order, "$.status")).isEqualTo("ordered");
        assertThat(read("/api/orders/" + order, "$.orderDate")).isEqualTo("2026-12-01");
        assertThat(read("/api/orders/" + order, "$.owner.code")).isEqualTo("E0004");
        // 明细行不变
        assertThat((Integer) JsonPath.read(
                        mvc.perform(get("/api/orders/" + order).header("Authorization", admin))
                                .andReturn()
                                .getResponse()
                                .getContentAsString(),
                        "$.lines.length()"))
                .isEqualTo(linesBefore);
    }

    @Test
    void createOrderWithLinesComputesTheAmount() throws Exception {
        var bucho = login("bucho", "viewer123");
        // 受注は顧客（T001）のプロジェクトに属する
        var project = jdbc.sql("select number from project where partner_id = :p order by number limit 1")
                .param("p", id("partner", "code", "T001"))
                .query(String.class)
                .single();
        var args = """
                {"projectNumber":"%s","partnerCode":"T001","title":"AI 创建的受注","contractType":"quasi_mandate","status":"prospect",
                 "startDate":"2027-04-01","endDate":"2027-09-30","deptCode":"SS1","ownerCode":"E0003",
                 "lines":[{"item":"SE 派遣","employeeCode":"E0007","unit":"month","unitPrice":800000,"quantity":6},
                          {"item":"设计","unit":"lot","unitPrice":300000,"quantity":1}]}""".formatted(project);
        var response = propose(bucho, "create_order", args);
        assertThat((String) JsonPath.read(response, "$.proposals[0].title")).isEqualTo("新建受注「AI 创建的受注」");
        assertThat((List<String>) JsonPath.read(response, "$.proposals[0].changes[*].label"))
                .contains("明细 1", "明细 2");
        assertThat(afterOf(response, "明细 1"))
                .contains("SE 派遣")
                .contains("800,000 JPY")
                .contains("6");
        assertThat(jdbc.sql("select count(*) from sales_order where title = 'AI 创建的受注'")
                        .query(Integer.class)
                        .single())
                .isZero();

        execute(bucho, "create_order", paramsOf(response)).andExpect(status().isOk());
        var amount = jdbc.sql("select amount from sales_order where title = 'AI 创建的受注'")
                .query(java.math.BigDecimal.class)
                .single();
        assertThat(amount).isEqualByComparingTo("5100000");

        // 问题转告 AI：没有明细、未知的编码、受注日
        propose(bucho, "create_order", args.replace("\"lines\":[", "\"x\":[").replace("\"x\"", "\"lines\":[],\"y\""));
        assertThat(model.lastToolResult()).contains("At least one line is required");
        propose(bucho, "create_order", args.replace("T001", "T999"));
        assertThat(model.lastToolResult()).contains("Unknown partner code: T999");
        propose(bucho, "create_order", args.replace("\"prospect\"", "\"ordered\""));
        assertThat(model.lastToolResult()).contains("orderDate is required");
    }

    // ---------- 入金・请求书 ----------

    /** 演示数据的请求书（10 月分）已入金；改为确认后未入金、没有消込 */
    private void makeInvoiceUnpaid() {
        jdbc.sql("delete from payment_allocation").update();
        jdbc.sql("delete from payment").update();
        jdbc.sql("update invoice set paid_amount = 0 where billing_month = date '2026-10-01'")
                .update();
        // 测试事务中的实体缓存已经过期（SQL 直接改了表）
        entityManager.clear();
    }

    @Test
    void registerPaymentAppliesItToTheInvoice() throws Exception {
        makeInvoiceUnpaid();
        var keiri = login("keiri", "viewer123");
        var number = jdbc.sql("select number from invoice where billing_month = date '2026-10-01'")
                .query(String.class)
                .single();
        var args = """
                {"partnerCode":"T001","paymentDate":"2026-11-30","amount":1621840,
                 "allocations":[{"invoiceNumber":"%s","amount":1621840,"fee":660}]}""".formatted(number);
        var response = propose(keiri, "register_payment", args);
        assertThat((String) JsonPath.read(response, "$.proposals[0].title")).isEqualTo("登记「株式会社さくらシステムズ」的入金");
        assertThat(afterOf(response, "入金额")).isEqualTo("1,621,840 JPY");
        assertThat(jdbc.sql("select count(*) from payment").query(Integer.class).single())
                .isZero();

        execute(keiri, "register_payment", paramsOf(response)).andExpect(status().isOk());
        assertThat(jdbc.sql("select paid_amount from invoice where billing_month = date '2026-10-01'")
                        .query(java.math.BigDecimal.class)
                        .single())
                .isEqualByComparingTo("1622500");

        // 超过余额：确认时由入金画面相同的检查拒绝
        var again = propose(keiri, "register_payment", args);
        execute(keiri, "register_payment", paramsOf(again)).andExpect(status().isBadRequest());
        // 不存在的请求番号、未来的…转告 AI
        propose(keiri, "register_payment", args.replace(number, "S9999-0001"));
        assertThat(model.lastToolResult()).contains("Unknown invoice number: S9999-0001");
    }

    @Test
    void cancelInvoiceNeedsAReasonAndNoPayments() throws Exception {
        var invoice = idWhere("invoice", "billing_month = date '2026-10-01'");
        var keiri = login("keiri", "viewer123");

        propose(keiri, "cancel_invoice", "{\"id\":\"%s\"}".formatted(invoice));
        assertThat(model.lastToolResult()).contains("reason is required");

        // 已有入金的请求书不能取消（演示数据已入金）
        var withPayments = propose(keiri, "cancel_invoice", "{\"id\":\"%s\",\"reason\":\"重复开具\"}".formatted(invoice));
        execute(keiri, "cancel_invoice", paramsOf(withPayments)).andExpect(status().isConflict());
        assertThat(jdbc.sql("select status from invoice where id = :id")
                        .param("id", invoice)
                        .query(String.class)
                        .single())
                .isEqualTo("ISSUED");

        makeInvoiceUnpaid();
        var response = propose(keiri, "cancel_invoice", "{\"id\":\"%s\",\"reason\":\"重复开具\"}".formatted(invoice));
        assertThat((List<String>) JsonPath.read(response, "$.proposals[0].changes[*].label"))
                .containsExactly("状态", "合计（含税）", "理由");
        execute(keiri, "cancel_invoice", paramsOf(response)).andExpect(status().isOk());
        assertThat(jdbc.sql("select status from invoice where id = :id")
                        .param("id", invoice)
                        .query(String.class)
                        .single())
                .isEqualTo("CANCELLED");
    }

    @Test
    void requestInvoiceIssueSubmitsTheApprovalForADraftOnly() throws Exception {
        var draft = idWhere("invoice", "billing_month = date '2026-11-01'");
        var issued = idWhere("invoice", "billing_month = date '2026-10-01'");
        var bucho = login("bucho", "viewer123");

        propose(bucho, "request_invoice_issue", "{\"id\":\"%s\"}".formatted(issued));
        assertThat(model.lastToolResult()).contains("Only a draft invoice can be submitted");

        var response = propose(bucho, "request_invoice_issue", "{\"id\":\"%s\"}".formatted(draft));
        assertThat((String) JsonPath.read(response, "$.proposals[0].title")).startsWith("申请确认请求书「");
        assertThat(jdbc.sql("select count(*) from sys.approval_request")
                        .query(Integer.class)
                        .single())
                .isZero();

        // 业务服务的检查照常有效：按小时的明细还没填稼働時間，不能提交
        execute(bucho, "request_invoice_issue", paramsOf(response))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.invoiceHoursRequired"));
        jdbc.sql("update invoice_line set work_hours = 160 where invoice_id = :id and work_hours is null")
                .param("id", draft)
                .update();
        entityManager.clear();
        response = propose(bucho, "request_invoice_issue", "{\"id\":\"%s\"}".formatted(draft));
        execute(bucho, "request_invoice_issue", paramsOf(response))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("已提交确认申请，请在「申请与承认」画面承认"));
        assertThat(jdbc.sql("select count(*) from sys.approval_request")
                        .query(Integer.class)
                        .single())
                .isEqualTo(1);
        // 草稿仍是草稿，承认后才确定
        assertThat(jdbc.sql("select status from invoice where id = :id")
                        .param("id", draft)
                        .query(String.class)
                        .single())
                .isEqualTo("DRAFT");
        // 同一张再次申请：已有进行中的申请
        execute(bucho, "request_invoice_issue", paramsOf(response)).andExpect(status().is4xxClientError());
    }

    // ---------- 社员 ----------

    @Test
    void updateEmployeeAssignmentDoesNotTouchPersonalData() throws Exception {
        var employee = id("employee", "code", "E0005");
        var before = mvc.perform(get("/api/employees/" + employee).header("Authorization", admin))
                .andReturn()
                .getResponse()
                .getContentAsString();
        var hr = login("hr", "viewer123");

        var response = propose(
                hr,
                "update_employee_assignment",
                "{\"id\":\"%s\",\"deptCode\":\"SS2\",\"positionCode\":\"\"}".formatted(employee));
        assertThat((String) JsonPath.read(response, "$.proposals[0].title")).startsWith("变更「");
        assertThat((List<String>) JsonPath.read(response, "$.proposals[0].changes[*].label"))
                .contains("担当部门");
        // 姓名等只在给用户的标题中；发给 AI 的结果里没有
        assertThat(model.lastToolResult()).doesNotContain(JsonPath.<String>read(before, "$.name"));

        execute(hr, "update_employee_assignment", paramsOf(response)).andExpect(status().isOk());
        var after = mvc.perform(get("/api/employees/" + employee).header("Authorization", admin))
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat((String) JsonPath.read(after, "$.deptId")).isNotEqualTo(JsonPath.read(before, "$.deptId"));
        // 个人信息不变
        for (var field : List.of("name", "nameKana", "birthDate", "email", "phone", "address", "hireDate"))
            assertThat((Object) JsonPath.read(after, "$." + field))
                    .as(field)
                    .isEqualTo(JsonPath.read(before, "$." + field));

        // 退职日不能早于入社日：转告 AI
        propose(hr, "update_employee_assignment", "{\"id\":\"%s\",\"retireDate\":\"1990-01-01\"}".formatted(employee));
        assertThat(model.lastToolResult()).contains("retireDate must not be before the hire date");
    }
}
