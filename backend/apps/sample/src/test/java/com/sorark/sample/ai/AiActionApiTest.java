package com.sorark.sample.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.sorark.raku.ai.AiPermissions;
import com.sorark.raku.system.role.Role;
import com.sorark.raku.system.role.RoleRepository;
import com.sorark.raku.system.user.PasswordPolicy;
import com.sorark.raku.system.user.SysUser;
import com.sorark.raku.system.user.SysUserRepository;
import com.sorark.raku.system.user.UserStatus;
import com.sorark.sample.ApiTestSupport;
import com.sorark.sample.SamplePermissions;
import com.sorark.sample.ai.StubChatModel.ToolCall;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.json.JsonMapper;

/** AI 的修改提案（raku-ai）：AI 只生成提案，用户确认后由 /api/ai/actions 执行。 */
@TestPropertySource(properties = {"raku.ai.enabled=true", "raku.ai.form-fill.model=fast-model"})
@Import(AiFormFillApiTest.StubModelConfig.class)
@SuppressWarnings("unchecked")
class AiActionApiTest extends ApiTestSupport {

    @Autowired
    StubChatModel model;

    @Autowired
    JsonMapper jsonMapper;

    @Autowired
    RoleRepository roles;

    @Autowired
    SysUserRepository users;

    @Autowired
    PasswordPolicy passwordPolicy;

    String admin;
    String customerId;

    @BeforeEach
    void setUp() throws Exception {
        model.reset();
        model.toolCalling = true;
        model.reply = "请确认";
        admin = adminToken();
        // customer2：普通 / 合作中
        var list = mvc.perform(get("/api/customers")
                        .param("keyword", "customer2@example.com")
                        .header("Authorization", admin))
                .andReturn()
                .getResponse()
                .getContentAsString();
        customerId = JsonPath.read(list, "$.list[0].id");
    }

    private String chat(String token) throws Exception {
        return mvc.perform(post("/api/ai/chat")
                        .header("Authorization", token)
                        .header("Accept-Language", "zh-CN")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"messages\":[{\"role\":\"user\",\"content\":\"改一下\"}]}"))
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
                .content(jsonMapper.writeValueAsString(params)));
    }

    private String customerStatus() throws Exception {
        var body = mvc.perform(get("/api/customers/" + customerId).header("Authorization", admin))
                .andReturn()
                .getResponse()
                .getContentAsString();
        return JsonPath.read(body, "$.status");
    }

    @Test
    void proposesAndExecutesAfterConfirmation() throws Exception {
        model.toolCalls.add(new ToolCall(
                "update_customer", "{\"id\":\"%s\",\"status\":\"inactive\",\"version\":999}".formatted(customerId)));
        var response = chat(admin);

        // 提案：标题与修改前后的值只给用户，AI 只知道改了哪些项目
        assertThat((String) JsonPath.read(response, "$.proposals[0].action")).isEqualTo("update_customer");
        assertThat((String) JsonPath.read(response, "$.proposals[0].title")).isEqualTo("修改客户「王芳2」");
        assertThat((List<String>) JsonPath.read(response, "$.proposals[0].changes[*].label"))
                .containsExactly("状态");
        assertThat((String) JsonPath.read(response, "$.proposals[0].changes[0].before"))
                .isEqualTo("合作中");
        assertThat((String) JsonPath.read(response, "$.proposals[0].changes[0].after"))
                .isEqualTo("已停止");
        Map<String, Object> params = JsonPath.read(response, "$.proposals[0].params");
        assertThat(params).containsEntry("status", "inactive").containsEntry("version", 0);
        assertThat(model.lastToolResult())
                .contains("waiting for the user's confirmation")
                .contains("状态");
        assertThat(model.lastToolResult()).doesNotContain("王芳").doesNotContain("合作中");
        // version 不给 AI 看
        var schema = StubChatModel.toolCallbacks(model.lastPrompt()).stream()
                .filter(c -> c.getToolDefinition().name().equals("update_customer"))
                .findFirst()
                .orElseThrow()
                .getToolDefinition()
                .inputSchema();
        assertThat(schema).contains("\"status\"").doesNotContain("version");
        // 确认前没有修改
        assertThat(customerStatus()).isEqualTo("active");

        execute(admin, "update_customer", params)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("已更新客户「王芳2」"));
        assertThat(customerStatus()).isEqualTo("inactive");
        // 同一提案再次执行：版本已变，409
        execute(admin, "update_customer", params)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("error.optimisticLock"));
    }

    @Test
    void noProposalWhenNothingChanges() throws Exception {
        model.toolCalls.add(
                new ToolCall("update_customer", "{\"id\":\"%s\",\"status\":\"active\"}".formatted(customerId)));
        model.toolCalls.add(new ToolCall("update_customer", "{\"id\":\"%s\",\"level\":\"vip\"}".formatted(customerId)));
        var response = chat(admin);
        assertThat((List<?>) JsonPath.read(response, "$.proposals")).isEmpty();
        assertThat(model.toolResults.get(0).getValue()).contains("Nothing would change");
        assertThat(model.toolResults.get(1).getValue()).contains("level must be");
    }

    @Test
    void actionsRequirePermission() throws Exception {
        var role = roles.save(
                new Role("ai-viewer", "AI 只读", null, Set.of(AiPermissions.USE, SamplePermissions.CUSTOMER_VIEW)));
        var user = new SysUser("aiviewer", passwordPolicy.encode("viewer123"), "AI 只读", UserStatus.ACTIVE);
        user.update("AI 只读", "aiviewer@example.com", null, List.of(role.getId()), UserStatus.ACTIVE);
        users.save(user);
        var token = login("aiviewer", "viewer123");

        chat(token);
        var offered = StubChatModel.toolCallbacks(model.lastPrompt()).stream()
                .map(c -> c.getToolDefinition().name())
                .toList();
        assertThat(offered).contains("search_customers", "process_approval").doesNotContain("update_customer");

        execute(token, "update_customer", Map.of("id", customerId, "status", "inactive", "version", 0))
                .andExpect(status().isForbidden());
        assertThat(customerStatus()).isEqualTo("active");
    }

    @Test
    void rejectsUnknownActionsAndBadParams() throws Exception {
        execute(admin, "drop_everything", Map.of()).andExpect(status().isNotFound());
        execute(admin, "update_customer", Map.of("status", "inactive")).andExpect(status().isBadRequest());
        execute(admin, "update_customer", Map.of("id", "not-a-uuid")).andExpect(status().isBadRequest());
        execute(login("viewer", "viewer123"), "update_customer", Map.of()).andExpect(status().isForbidden());
    }

    @Test
    void approvalAssist() throws Exception {
        // viewer 提交信用额度变更申请；第 1 步由 customer:edit 的人（user1，editor）承认
        var viewer = login("viewer", "viewer123");
        var created = mvc.perform(post("/api/credit-limit-requests")
                        .header("Authorization", viewer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":\"%s\",\"creditLimit\":\"9000000\",\"reason\":\"取引拡大\"}"
                                .formatted(customerId)))
                .andExpect(status().is2xxSuccessful())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String approvalId = JsonPath.read(created, "$.id");
        var user1 = login("user1", "viewer123");

        // 退回需要理由
        model.toolCalls.add(
                new ToolCall("process_approval", "{\"id\":\"%s\",\"decision\":\"return\"}".formatted(approvalId)));
        model.toolCalls.add(new ToolCall(
                "process_approval",
                "{\"id\":\"%s\",\"decision\":\"approve\",\"comment\":\"OK\"}".formatted(approvalId)));
        var response = chat(user1);
        assertThat(model.toolResults.get(0).getValue()).contains("\"error\"");
        assertThat((List<?>) JsonPath.read(response, "$.proposals")).hasSize(1);
        assertThat((String) JsonPath.read(response, "$.proposals[0].title"))
                .contains("信用额度变更")
                .contains("访客");
        assertThat((List<String>) JsonPath.read(response, "$.proposals[0].changes[*].label"))
                .containsExactly("处理", "评论");
        assertThat((List<String>) JsonPath.read(response, "$.proposals[0].changes[*].after"))
                .containsExactly("承认", "OK");
        assertThat(model.toolResults.get(1).getValue()).doesNotContain("访客");
        Map<String, Object> params = JsonPath.read(response, "$.proposals[0].params");

        // 确认后执行：与承认画面相同，由 ApprovalService 检查是否轮到该用户
        execute(user1, "process_approval", params)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("已承认"));
        var detail = mvc.perform(get("/api/approvals/" + approvalId).header("Authorization", user1))
                .andReturn()
                .getResponse()
                .getContentAsString();
        assertThat((Integer) JsonPath.read(detail, "$.request.currentStep")).isEqualTo(2);
    }
}
