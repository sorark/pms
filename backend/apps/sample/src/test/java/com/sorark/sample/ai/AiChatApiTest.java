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
import com.sorark.sample.ai.StubChatModel.ToolCall;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.MessageType;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

/** AI 对话（raku-ai）：用替身模型验证工具的权限、姓名代号、个人信息不发送，不调用外部服务。 */
@TestPropertySource(properties = {"raku.ai.enabled=true", "raku.ai.form-fill.model=fast-model"})
@Import(AiFormFillApiTest.StubModelConfig.class)
class AiChatApiTest extends ApiTestSupport {

    static final Pattern TOKEN = Pattern.compile("\\[\\[P:[0-9a-f]{8}]]");

    @Autowired
    StubChatModel model;

    @Autowired
    RoleRepository roles;

    @Autowired
    SysUserRepository users;

    @Autowired
    PasswordPolicy passwordPolicy;

    @BeforeEach
    void resetModel() {
        model.reset();
        model.toolCalling = true;
        model.reply = "OK";
    }

    private ResultActions chat(String token, String messages) throws Exception {
        return mvc.perform(post("/api/ai/chat")
                .header("Authorization", token)
                .header("Accept-Language", "zh-CN")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"messages\":%s,\"screens\":[{\"title\":\"客户管理\",\"path\":\"/customers\"},"
                                .formatted(messages)
                        + "{\"title\":\"外部\",\"path\":\"https://evil.example.com\"}]}"));
    }

    private static String ask(String question) {
        return "[{\"role\":\"user\",\"content\":\"%s\"}]".formatted(question);
    }

    private List<String> offeredTools() {
        return StubChatModel.toolCallbacks(model.lastPrompt()).stream()
                .map(c -> c.getToolDefinition().name())
                .toList();
    }

    @Test
    void settingsIncludeChat() throws Exception {
        mvc.perform(get("/api/ai/settings").header("Authorization", adminToken()))
                .andExpect(jsonPath("$.chat").value(true));
        mvc.perform(get("/api/ai/settings").header("Authorization", login("viewer", "viewer123")))
                .andExpect(jsonPath("$.chat").value(false));
    }

    @Test
    void answersWithCustomerToolWithoutSendingEmails() throws Exception {
        model.toolCalls.add(new ToolCall("search_customers", "{\"keyword\":\"customer\",\"status\":\"inactive\"}"));
        model.reply = "停用的客户有 12 家，见 [客户管理](/customers)";

        chat(adminToken(), ask("停用的客户有几家？"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content").value("停用的客户有 12 家，见 [客户管理](/customers)"));

        assertThat(offeredTools()).contains("search_customers", "search_approvals");
        var result = model.lastToolResult();
        assertThat(result)
                .contains("\"total\":")
                .contains("\"status\":\"inactive\"")
                .contains("/customers?keyword=");
        assertThat(result).doesNotContain("@example.com").doesNotContain("\"email\"");

        // 系统提示、今天的日期与画面一览（外部链接不发送）、用户的问题
        var messages = model.lastPrompt().getInstructions();
        assertThat(messages.get(0).getMessageType()).isEqualTo(MessageType.SYSTEM);
        assertThat(messages.get(1).getText())
                .contains("Today: ")
                .contains("Asia/Tokyo")
                .contains("- 客户管理: /customers")
                .doesNotContain("evil");
        assertThat(messages.getLast().getText()).isEqualTo("停用的客户有几家？");
    }

    @Test
    void namesAreSentAsTokensAndReturnedForDisplay() throws Exception {
        model.toolCalls.add(new ToolCall("search_approvals", "{\"scope\":\"all\"}"));
        var admin = adminToken();
        // viewer 提交一件信用额度变更申请
        var viewer = login("viewer", "viewer123");
        var list = mvc.perform(get("/api/customers")
                        .param("keyword", "customer1@example.com")
                        .header("Authorization", viewer))
                .andReturn()
                .getResponse()
                .getContentAsString();
        String customerId = JsonPath.read(list, "$.list[0].id");
        mvc.perform(post("/api/credit-limit-requests")
                        .header("Authorization", viewer)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":\"%s\",\"creditLimit\":\"9000000\",\"reason\":\"取引拡大\"}"
                                .formatted(customerId)))
                .andExpect(status().is2xxSuccessful());

        model.answer = () -> {
            var m = TOKEN.matcher(model.lastToolResult());
            assertThat(m.find()).isTrue();
            return "申请人是 " + m.group() + "。";
        };
        var response = chat(admin, ask("访客的申请怎么样了？"))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();

        var result = model.lastToolResult();
        assertThat(result).contains("/approvals/").contains("\"status\":\"pending\"");
        assertThat(result).doesNotContain("访客").doesNotContain("summary");
        String content = JsonPath.read(response, "$.content");
        var token = content.substring("申请人是 ".length(), content.length() - 1);
        assertThat(TOKEN.matcher(token).matches()).isTrue();
        assertThat((String) JsonPath.read(response, "$.names['" + token + "']")).isEqualTo("访客");

        // 下一次提问带上之前的对话（含代号），原样发给模型
        model.reset();
        model.toolCalling = true;
        model.reply = "好的";
        var history = "[{\"role\":\"user\",\"content\":\"访客的申请怎么样了？\"},"
                + "{\"role\":\"assistant\",\"content\":\"%s\"},".formatted(content)
                + "{\"role\":\"user\",\"content\":\"谢谢\"}]";
        chat(admin, history)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.names").isEmpty());
        var messages = model.lastPrompt().getInstructions();
        assertThat(messages).hasSize(5);
        assertThat(messages.get(3).getMessageType()).isEqualTo(MessageType.ASSISTANT);
        assertThat(messages.get(3).getText()).isEqualTo(content);
    }

    @Test
    void toolsRequirePermission() throws Exception {
        var role = roles.save(new Role("ai-only", "AI", null, Set.of(AiPermissions.USE)));
        var user = new SysUser("aionly", passwordPolicy.encode("viewer123"), "AI 用户", UserStatus.ACTIVE);
        user.update("AI 用户", "aionly@example.com", null, List.of(role.getId()), UserStatus.ACTIVE);
        users.save(user);

        chat(login("aionly", "viewer123"), ask("有哪些客户？")).andExpect(status().isOk());
        // 没有 customer:view / customer:edit：不提供客户的查询与修改；承认申请（自己的、轮到自己的）登录即可
        assertThat(offeredTools()).containsExactlyInAnyOrder("search_approvals", "process_approval");
    }

    @Test
    void toolErrorsAreReportedToTheModel() throws Exception {
        model.toolCalls.add(new ToolCall("search_approvals", "{\"status\":\"unknown\"}"));
        model.toolCalls.add(new ToolCall("search_customers", "{\"level\":\"vip\"}"));
        model.toolCalls.add(new ToolCall("search_customers", "not json"));
        chat(adminToken(), ask("?")).andExpect(status().isOk());
        assertThat(model.toolResults.get(0).getValue()).contains("\"error\"").contains("status must be");
        assertThat(model.toolResults.get(1).getValue()).contains("\"error\"");
        assertThat(model.toolResults.get(2).getValue()).contains("Invalid arguments");
    }

    @Test
    void limitsToolCallsPerAnswer() throws Exception {
        for (int i = 0; i < 11; i++) model.toolCalls.add(new ToolCall("search_customers", "{}"));
        chat(adminToken(), ask("?")).andExpect(status().isOk());
        assertThat(model.toolResults.get(9).getValue()).contains("\"total\"");
        assertThat(model.lastToolResult()).contains("Too many tool calls");
    }

    @Test
    void validatesConversation() throws Exception {
        var admin = adminToken();
        chat(admin, "[{\"role\":\"assistant\",\"content\":\"hi\"}]")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.aiChatLastNotUser"));
        chat(admin, ask("x".repeat(4001)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.aiTextTooLong"));
        chat(admin, "[]").andExpect(status().isBadRequest());
        // viewer 没有 system:ai:use
        chat(login("viewer", "viewer123"), ask("hi")).andExpect(status().isForbidden());
    }

    @Test
    void sendsOnlyRecentMessages() throws Exception {
        var sb = new StringBuilder("[");
        for (int i = 0; i < 15; i++)
            sb.append("{\"role\":\"user\",\"content\":\"q%d\"},{\"role\":\"assistant\",\"content\":\"a%d\"},"
                    .formatted(i, i));
        sb.append("{\"role\":\"user\",\"content\":\"last\"}]");
        chat(adminToken(), sb.toString()).andExpect(status().isOk());
        var messages = model.lastPrompt().getInstructions();
        // 系统提示 2 条 + 最近 20 条中从用户消息开始的 19 条
        assertThat(messages).hasSize(2 + 19);
        assertThat(messages.get(2).getMessageType()).isEqualTo(MessageType.USER);
        assertThat(messages.getLast().getText()).isEqualTo("last");
    }

    @Test
    void modelFailureIsBadGateway() throws Exception {
        model.failure = new IllegalStateException("boom");
        chat(adminToken(), ask("hi"))
                .andExpect(status().isBadGateway())
                .andExpect(jsonPath("$.code").value("error.aiChatFailed"));
    }
}
