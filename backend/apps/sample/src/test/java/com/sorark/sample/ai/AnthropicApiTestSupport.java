package com.sorark.sample.ai;

import com.jayway.jsonpath.JsonPath;
import com.sorark.sample.TestcontainersConfiguration;
import java.io.IOException;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.client.RestClient;

/**
 * 用真实的 Spring AI Anthropic 模型（厂商 SDK）经过假的 Anthropic 服务（{@link FakeAnthropicServer}）测试 API Key 方式：
 * 检查实际发出的请求，不调用外部服务。需要真实端口，所以不用 MockMvc 和测试事务。
 */
@SpringBootTest(
        webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = {
            "raku.system.file.local-dir=target/test-files",
            "raku.system.job.enabled=false",
            "raku.ai.enabled=true",
            "raku.ai.cli.enabled=false",
            "spring.ai.anthropic.api-key=test-key"
        })
@Import(TestcontainersConfiguration.class)
abstract class AnthropicApiTestSupport {

    static final FakeAnthropicServer anthropic;

    static {
        try {
            anthropic = new FakeAnthropicServer();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        Runtime.getRuntime().addShutdownHook(new Thread(anthropic::close));
    }

    @DynamicPropertySource
    static void anthropicUrl(DynamicPropertyRegistry registry) {
        registry.add("spring.ai.anthropic.base-url", anthropic::baseUrl);
    }

    @Value("http://localhost:${local.server.port}")
    String base;

    @BeforeEach
    void resetFake() {
        anthropic.requests.clear();
        anthropic.handler = request -> FakeAnthropicServer.Reply.text("ok");
    }

    record Reply(int status, String body) {}

    String login() {
        var body = RestClient.create(base)
                .post()
                .uri("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"username\":\"admin\",\"password\":\"admin123\"}")
                .retrieve()
                .body(String.class);
        return JsonPath.read(body, "$.token");
    }

    /** 对话。{@code screens} 是 JSON 数组；非 2xx 也返回状态码和内容 */
    Reply chat(String token, String message, String screens, String language) {
        var request = RestClient.create(base)
                .method(HttpMethod.POST)
                .uri("/api/ai/chat")
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        if (language != null) request.header(HttpHeaders.ACCEPT_LANGUAGE, language);
        return request.body("{\"messages\":[{\"role\":\"user\",\"content\":\"%s\"}],\"screens\":%s}"
                        .formatted(message, screens))
                .exchange((req, res) -> new Reply(
                        res.getStatusCode().value(), new String(res.getBody().readAllBytes())));
    }

    /** 先调用工具、收到结果后回答 */
    static java.util.function.Function<tools.jackson.databind.JsonNode, FakeAnthropicServer.Reply> toolThenAnswer(
            String tool, String answer) {
        return request -> request.toString().contains("tool_result")
                ? FakeAnthropicServer.Reply.text(answer)
                : FakeAnthropicServer.Reply.toolUse(tool, "{}");
    }
}
