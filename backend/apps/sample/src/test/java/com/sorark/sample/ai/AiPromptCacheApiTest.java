package com.sorark.sample.ai;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/**
 * API Key 方式（真实的 Anthropic 模型对象 + 假服务）的对话：工具循环由框架完成，提示缓存默认打开且标记位置正确。
 *
 * <p>Spring AI 2.x 的模型不在内部执行工具，框架自己执行并继续请求；过去的测试用替身模型模拟了内部执行，没有覆盖这条路径。
 */
class AiPromptCacheApiTest extends AnthropicApiTestSupport {

    private static final String SCREENS = "[{\"title\":\"Customers\",\"path\":\"/customers\"}]";

    private static boolean hasCache(JsonNode node) {
        return node.has("cache_control");
    }

    @Test
    void frameworkRunsTheToolLoopAndReturnsTheAnswer() {
        anthropic.handler = toolThenAnswer("search_customers", "There are customers.");
        var reply = chat(login(), "how many customers?", SCREENS, null);

        assertThat(reply.status()).isEqualTo(200);
        assertThat((String) JsonPath.read(reply.body(), "$.content")).isEqualTo("There are customers.");
        // 第 1 次请求得到工具调用，执行后第 2 次请求带上工具结果
        assertThat(anthropic.requests).hasSize(2);
        var second = anthropic.requests.get(1).path("messages");
        assertThat(second.get(1).path("content").get(0).path("type").asString()).isEqualTo("tool_use");
        var result = second.get(2).path("content").get(0);
        assertThat(result.path("type").asString()).isEqualTo("tool_result");
        // 工具真的以当前用户的身份执行了（查到了演示数据中的客户）
        assertThat(result.path("content").toString()).contains("total");
    }

    @Test
    void toolRoundsAreCapped() {
        // 模型一直要求调用工具：不能无限循环
        anthropic.handler = request -> FakeAnthropicServer.Reply.toolUse("search_customers", "{}");
        var reply = chat(login(), "loop", SCREENS, null);

        assertThat(reply.status()).isEqualTo(502);
        assertThat((String) JsonPath.read(reply.body(), "$.code")).isEqualTo("error.aiChatFailed");
        // 最多 maxToolCalls(10) + 2 轮，加上最初的一次
        assertThat(anthropic.requests).hasSizeLessThanOrEqualTo(13);
    }

    @Test
    void toolsAndTheFixedSystemPromptAreCachedAndNothingElse() {
        anthropic.handler = toolThenAnswer("search_customers", "ok");
        chat(login(), "how many customers?", SCREENS, null);

        var request = anthropic.requests.getFirst();
        // 工具：只有最后一个带标记（缓存「到这里为止」的所有工具定义）
        var tools = request.path("tools");
        assertThat(tools.size()).isGreaterThan(1);
        for (int i = 0; i < tools.size(); i++)
            assertThat(hasCache(tools.get(i))).as("tool %d", i).isEqualTo(i == tools.size() - 1);
        // 系统提示：固定的提示单独成块并带标记；随用户 / 日期变化的块（今天的日期、语言、画面）不带
        var system = request.path("system");
        assertThat(system.size()).isEqualTo(2);
        assertThat(system.get(0).path("text").asString()).startsWith("You are the assistant");
        assertThat(hasCache(system.get(0))).isTrue();
        assertThat(system.get(1).path("text").asString()).startsWith("Today:");
        assertThat(hasCache(system.get(1))).isFalse();
        // 对话内容不缓存（用户的消息很短；报告的数据是一次性的大块，缓存只会多付写入费用）
        assertThat(request.path("messages").toString()).doesNotContain("cache_control");
    }

    @Test
    void cachedPrefixIsStableAcrossRoundsAndUsers() {
        var token = login();
        anthropic.handler = toolThenAnswer("search_customers", "ok");
        chat(token, "how many customers?", SCREENS, "en");
        // 另一个用户：语言和可打开的画面都不同（用同一个账号、不同的请求参数模拟）
        anthropic.handler = toolThenAnswer("search_customers", "ok");
        chat(token, "how many customers?", "[{\"title\":\"受注\",\"path\":\"/orders\"}]", "ja");

        List<JsonNode> r = new ArrayList<>(anthropic.requests);
        assertThat(r).hasSize(4);
        // 缓存前缀（工具定义 + 固定的系统提示）逐字节一致：同一次对话的各轮之间、不同用户之间
        for (var other : r) {
            assertThat(other.path("tools")).isEqualTo(r.getFirst().path("tools"));
            assertThat(other.path("system").get(0))
                    .isEqualTo(r.getFirst().path("system").get(0));
        }
        // 易变的部分在缓存标记之后（语言、画面不同时只有这一块不同）
        assertThat(r.get(2).path("system").get(1))
                .isNotEqualTo(r.getFirst().path("system").get(1));
        // 同一次对话内，第 2 轮的消息是第 1 轮的追加（不改动之前的内容）
        assertThat(r.get(1).path("messages").get(0))
                .isEqualTo(r.getFirst().path("messages").get(0));
    }
}
