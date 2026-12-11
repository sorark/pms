package com.sorark.sample.ai;

import static org.assertj.core.api.Assertions.assertThat;

import com.jayway.jsonpath.JsonPath;
import com.sorark.sample.TestcontainersConfiguration;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.client.RestClient;

/**
 * 命令行方式的 AI（raku.ai.cli）：启动真实的 Web 服务器，用假的命令行（{@link FakeCli}）走完整流程——
 * 命令行作为 MCP 客户端，带着为本次调用签发的令牌通过 HTTP 回调本系统的工具。其余的 AI 功能（填表、筛选）
 * 只是换了模型，用 {@link CliChatModelTest} 验证即可。
 *
 * <p>需要真实端口（命令行是另一个进程），所以不用 MockMvc 和测试事务。
 */
@SpringBootTest(
        webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = {
            "raku.system.file.local-dir=target/test-files",
            "raku.system.job.enabled=false",
            "raku.ai.enabled=true",
            "raku.ai.cli.enabled=true",
            "raku.ai.cli.timeout=60s",
            "raku.ai.cli.oauth-token=",
            "raku.ai.form-fill.model=fast-model"
        })
@Import(TestcontainersConfiguration.class)
class AiCliApiTest {

    @DynamicPropertySource
    static void cli(DynamicPropertyRegistry registry) {
        var command = FakeCli.command();
        for (int i = 0; i < command.size(); i++) {
            var part = command.get(i);
            registry.add("raku.ai.cli.command[" + i + "]", () -> part);
        }
    }

    @Value("http://localhost:${local.server.port}")
    String base;

    record Reply(HttpStatusCode status, String body) {}

    private Reply send(HttpMethod method, String path, String token, String body, String... headers) {
        var client = RestClient.create(base);
        var request = client.method(method).uri(path).contentType(MediaType.APPLICATION_JSON);
        if (token != null) request.header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        for (int i = 0; i < headers.length; i += 2) request.header(headers[i], headers[i + 1]);
        if (body != null) request.body(body);
        return request.exchange((req, res) ->
                new Reply(res.getStatusCode(), new String(res.getBody().readAllBytes())));
    }

    private String login() {
        var reply =
                send(HttpMethod.POST, "/api/auth/login", null, "{\"username\":\"admin\",\"password\":\"admin123\"}");
        assertThat(reply.status().value()).isEqualTo(200);
        return JsonPath.read(reply.body(), "$.token");
    }

    private static String chat(String message) {
        return "{\"messages\":[{\"role\":\"user\",\"content\":\"%s\"}],\"screens\":[]}".formatted(message);
    }

    @Test
    void chatCallsToolsBackThroughMcp() {
        var token = login();
        // 假命令行像真实的一样：读取 mcp.json → initialize → tools/list → tools/call（带令牌访问本系统）
        var reply = send(HttpMethod.POST, "/api/ai/chat", token, chat("@tool search_customers {}"));
        assertThat(reply.status().value()).isEqualTo(200);
        // 回答就是工具的返回：以管理员身份查到了演示数据中的客户
        String content = JsonPath.read(reply.body(), "$.content");
        assertThat((Integer) JsonPath.read(content, "$.total")).isPositive();
        assertThat((List<?>) JsonPath.read(content, "$.rows")).isNotEmpty();
    }

    @Test
    void chatWithoutToolsAndFailures() {
        var token = login();
        assertThat(JsonPath.<String>read(
                        send(HttpMethod.POST, "/api/ai/chat", token, chat("hello"))
                                .body(),
                        "$.content"))
                .isEqualTo("ok");

        // 命令行失败：502 + 错误码（详情只记在日志里）
        var failed = send(HttpMethod.POST, "/api/ai/chat", token, chat("@fail"));
        assertThat(failed.status().value()).isEqualTo(502);
        assertThat((String) JsonPath.read(failed.body(), "$.code")).isEqualTo("error.aiChatFailed");
    }

    @Test
    void searchAndFormFillUseTheCliToo() {
        var token = login();
        var reply = send(
                HttpMethod.POST,
                "/api/ai/search",
                token,
                "{\"text\":\"vip customers\",\"fields\":[{\"name\":\"level\",\"kind\":\"text\"}]}");
        assertThat(reply.status().value()).isEqualTo(200);
        assertThat(reply.body()).isEqualTo("{\"values\":{},\"expression\":null,\"unmatched\":null}");
    }

    @Test
    void mcpEndpointRequiresLoginAndAValidSession() {
        var path = "/api/ai/cli/mcp/" + "0".repeat(32);
        var ping = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"ping\"}";
        // 没有登录令牌：框架的认证拦截（401）
        assertThat(send(HttpMethod.POST, path, null, ping).status().value()).isEqualTo(401);
        var token = login();
        // 登录了也没有对应的会话：当作不存在
        assertThat(send(HttpMethod.POST, path, token, ping).status().value()).isEqualTo(404);
        // 经过代理转发的请求（命令行就在本机，不会有）：不接受
        assertThat(send(HttpMethod.POST, path, token, ping, "X-Forwarded-For", "203.0.113.9")
                        .status()
                        .value())
                .isEqualTo(404);
        // GET（服务器推送流）：明确 405，不作为错误
        assertThat(send(HttpMethod.GET, path, token, null).status().value()).isEqualTo(405);
    }
}
