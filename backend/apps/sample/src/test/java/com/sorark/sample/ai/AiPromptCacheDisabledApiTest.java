package com.sorark.sample.ai;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

/** 提示缓存是默认值（{@link AiDefaultsEnvironmentPostProcessorTest} 之外的覆盖）：业务系统可以用配置关闭。 */
@TestPropertySource(properties = "spring.ai.anthropic.chat.options.cache-options.strategy=NONE")
class AiPromptCacheDisabledApiTest extends AnthropicApiTestSupport {

    @Test
    void canBeSwitchedOffByConfiguration() {
        anthropic.handler = toolThenAnswer("search_customers", "ok");
        var reply = chat(login(), "how many customers?", "[]", null);

        assertThat(reply.status()).isEqualTo(200);
        assertThat(anthropic.requests).hasSize(2);
        for (var request : anthropic.requests) assertThat(request.toString()).doesNotContain("cache_control");
    }
}
