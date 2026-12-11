package com.sorark.sample.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.sorark.sample.ApiTestSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.MessageType;
import org.springframework.ai.model.tool.StructuredOutputChatOptions;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.ResultActions;

/** 自然语言筛选（raku-ai）：用替身模型验证提示与结果的校验，不调用外部服务。 */
@TestPropertySource(properties = {"raku.ai.enabled=true", "raku.ai.form-fill.model=fast-model"})
@Import(AiFormFillApiTest.StubModelConfig.class)
class AiSearchApiTest extends ApiTestSupport {

    static final String FIELDS = """
            [
              {"name":"keyword","label":"名称 / 邮箱","kind":"text"},
              {"name":"level","label":"等级","kind":"select","options":[{"value":"key","label":"重点客户"},{"value":"normal","label":"普通客户"}]},
              {"name":"status","label":"状态","kind":"select","options":[{"value":"active","label":"启用"},{"value":"inactive","label":"停用"}]},
              {"name":"createdFrom","label":"创建日期（起）","kind":"date"}
            ]""";

    @Autowired
    StubChatModel model;

    @BeforeEach
    void resetModel() {
        model.reset();
    }

    private ResultActions search(String token, String text) throws Exception {
        return mvc.perform(post("/api/ai/search")
                .header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fields\":%s,\"text\":\"%s\",\"context\":\"客户\"}".formatted(FIELDS, text)));
    }

    @Test
    void readsConditions() throws Exception {
        model.reply = """
                {"values":[
                  {"name":"level","value":"key"},
                  {"name":"status","value":"停用"},
                  {"name":"createdFrom","value":"2026-11-01"},
                  {"name":"unknown","value":"x"}
                ]}""";
        search(adminToken(), "上个月以后新建的、停用的重点客户")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.values.level").value("key"))
                .andExpect(jsonPath("$.values.status").value("inactive"))
                .andExpect(jsonPath("$.values.createdFrom").value("2026-11-01"))
                .andExpect(jsonPath("$.values.unknown").doesNotExist())
                .andExpect(jsonPath("$.values.keyword").doesNotExist());

        var prompt = model.lastPrompt();
        var messages = prompt.getInstructions();
        assertThat(messages.get(0).getMessageType()).isEqualTo(MessageType.SYSTEM);
        assertThat(messages.get(0).getText()).contains("search conditions");
        assertThat(messages.get(1).getText())
                .contains("<request>\n上个月以后新建的、停用的重点客户\n</request>")
                .contains("<today>")
                .contains("<form>客户</form>");
        var options = (StructuredOutputChatOptions) prompt.getOptions();
        assertThat(options.getModel()).isEqualTo("fast-model");
        assertThat(options.getOutputSchema()).contains("createdFrom");
    }

    @Test
    void expressionIsReturnedOnlyWhenRequestedAndUnmatchedPartsAreReported() throws Exception {
        model.reply = """
                {"values":[{"name":"level","value":"key"}],
                 "expression":"credit_limit >= 1000000","expressionLabel":"信用额度 100 万以上",
                 "unmatched":"去年来过的"}""";
        // 请求中有条件式的写法：返回条件式；没能转换的部分也返回
        mvc.perform(post("/api/ai/search")
                        .header("Authorization", adminToken())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                                "{\"fields\":%s,\"text\":\"q\",\"expression\":\"SQL on customers\"}".formatted(FIELDS)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.values.level").value("key"))
                .andExpect(jsonPath("$.expression.value").value("credit_limit >= 1000000"))
                .andExpect(jsonPath("$.expression.label").value("信用额度 100 万以上"))
                .andExpect(jsonPath("$.unmatched").value("去年来过的"));
        assertThat(model.lastPrompt().getInstructions().get(1).getText())
                .startsWith("<expression>\nSQL on customers\n</expression>");
        assertThat(((StructuredOutputChatOptions) model.lastPrompt().getOptions()).getOutputSchema())
                .contains("expressionLabel")
                .contains("unmatched");

        // 没有条件式的写法：即使 AI 写了也不返回
        search(adminToken(), "q")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.expression").doesNotExist())
                .andExpect(jsonPath("$.unmatched").value("去年来过的"));
    }

    @Test
    void settingsIncludeSearch() throws Exception {
        mvc.perform(get("/api/ai/settings").header("Authorization", adminToken()))
                .andExpect(jsonPath("$.search").value(true));
    }

    @Test
    void validatesRequest() throws Exception {
        var admin = adminToken();
        search(admin, " ")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.aiSearchEmpty"));
        search(admin, "x".repeat(501))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("error.aiTextTooLong"));
        search(login("viewer", "viewer123"), "停用的客户").andExpect(status().isForbidden());
        assertThat(model.prompts).isEmpty();
    }
}
