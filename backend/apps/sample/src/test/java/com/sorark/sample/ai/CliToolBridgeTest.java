package com.sorark.sample.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import com.sorark.raku.ai.RakuAiProperties;
import com.sorark.raku.ai.cli.CliToolBridge;
import com.sorark.raku.security.RakuSecurityProperties;
import com.sorark.raku.security.TokenService;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.definition.ToolDefinition;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 命令行回调工具的桥（{@link CliToolBridge}）：会话、令牌、MCP（JSON-RPC）的处理、工具的执行环境。
 * 不依赖 Spring 和数据库；经过真实 HTTP 与认证的流程见 {@link AiCliApiTest}。
 */
class CliToolBridgeTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final String SECRET = "test-secret-test-secret-test-secret-123456";

    private final RakuAiProperties.Cli config = new RakuAiProperties.Cli(
            true, List.of("claude"), Duration.ofSeconds(120), 2, List.of(), "http://127.0.0.1:9999/", null, null);
    private final TokenService tokens = new TokenService(
            new NimbusJwtEncoder(
                    new ImmutableSecret<>(new SecretKeySpec(SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"))),
            new RakuSecurityProperties(SECRET, Duration.ofHours(12), List.of()));
    private final CliToolBridge bridge = new CliToolBridge(config, tokens, JSON);

    private static UsernamePasswordAuthenticationToken user(String id) {
        return new UsernamePasswordAuthenticationToken(id, null, List.of(new SimpleGrantedAuthority("customer:view")));
    }

    /** 回调：返回收到的参数、调用时的语言 */
    private static ToolCallback echoTool(String name) {
        return new ToolCallback() {
            @Override
            public ToolDefinition getToolDefinition() {
                return ToolDefinition.builder()
                        .name(name)
                        .description("Echo tool")
                        .inputSchema("{\"type\":\"object\",\"properties\":{\"q\":{\"type\":\"string\"}}}")
                        .build();
            }

            @Override
            public String call(String input) {
                return "{\"input\":%s,\"locale\":\"%s\"}"
                        .formatted(input, LocaleContextHolder.getLocale().toLanguageTag());
            }
        };
    }

    private JsonNode rpc(CliToolBridge.Session session, String id, String user, String body) throws Exception {
        return JSON.readTree(bridge.handle(sessionId(session), user(user), body));
    }

    /** 会话 ID：MCP 配置的地址最后一段 */
    private static String sessionId(CliToolBridge.Session session) {
        var url = JSON.readTree(session.mcpConfig())
                .path("mcpServers")
                .path("raku")
                .path("url")
                .asString();
        return url.substring(url.lastIndexOf('/') + 1);
    }

    @Test
    void mcpConfigHasAddressAndShortLivedTokenOfTheUser() throws Exception {
        try (var session = bridge.open(List.of(echoTool("t")), user("u-1"))) {
            var server = JSON.readTree(session.mcpConfig()).path("mcpServers").path("raku");
            assertThat(server.path("type").asString()).isEqualTo("http");
            // 地址末尾的 / 去掉；每次会话 128 位随机 ID
            assertThat(server.path("url").asString())
                    .matches("http://127\\.0\\.0\\.1:9999/api/ai/cli/mcp/[0-9a-f]{32}");
            var header = server.path("headers").path("Authorization").asString();
            assertThat(header).startsWith("Bearer ");
            var payload = JSON.readTree(
                    Base64.getUrlDecoder().decode(header.substring(7).split("\\.")[1]));
            assertThat(payload.path("sub").asString()).isEqualTo("u-1");
            // 有效期 = 一次调用的上限（120 秒）+ 余量，而不是登录令牌的 12 小时
            assertThat(payload.path("exp").asLong() - payload.path("iat").asLong())
                    .isEqualTo(180);
        }
    }

    @Test
    void needsAUserAndAReachableAddress() {
        assertThatThrownBy(() -> bridge.open(List.of(), null)).isInstanceOf(IllegalStateException.class);
        var noAddress = new CliToolBridge(
                new RakuAiProperties.Cli(
                        true, List.of("claude"), Duration.ofSeconds(5), 1, List.of(), null, null, null),
                tokens,
                JSON);
        // 还没有启动 Web 服务器，又没有配置 mcp-base-url
        assertThatThrownBy(() -> noAddress.open(List.of(), user("u-1"))).isInstanceOf(IllegalStateException.class);
    }

    @Test
    void handshakeListAndCall() throws Exception {
        try (var session = bridge.open(List.of(echoTool("echo_a"), echoTool("echo_b")), user("u-1"))) {
            var init = rpc(
                    session,
                    "1",
                    "u-1",
                    "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\",\"params\":{\"protocolVersion\":\"2025-11-25\"}}");
            assertThat(init.path("id").asInt()).isEqualTo(1);
            assertThat(init.path("result").path("protocolVersion").asString()).isEqualTo("2025-11-25");
            assertThat(init.path("result").path("capabilities").has("tools")).isTrue();

            // 通知没有响应（HTTP 202）
            assertThat(bridge.handle(
                            sessionId(session),
                            user("u-1"),
                            "{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}"))
                    .isNull();

            var list = rpc(session, "2", "u-1", "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/list\"}");
            var tools = list.path("result").path("tools");
            assertThat(tools.valueStream().map(t -> t.path("name").asString())).containsExactly("echo_a", "echo_b");
            assertThat(tools.get(0).path("description").asString()).isEqualTo("Echo tool");
            assertThat(tools.get(0).path("inputSchema").path("type").asString()).isEqualTo("object");

            var call = rpc(
                    session,
                    "3",
                    "u-1",
                    "{\"jsonrpc\":\"2.0\",\"id\":3,\"method\":\"tools/call\",\"params\":{\"name\":\"echo_b\",\"arguments\":{\"q\":\"abc\"}}}");
            assertThat(call.path("result").path("isError").asBoolean()).isFalse();
            var text = JSON.readTree(
                    call.path("result").path("content").get(0).path("text").asString());
            assertThat(text.path("input").path("q").asString()).isEqualTo("abc");
        }
    }

    @Test
    void unknownMethodAndToolAreJsonRpcErrors() throws Exception {
        try (var session = bridge.open(List.of(echoTool("echo_a")), user("u-1"))) {
            // 真实命令行最先探测 server/discover：返回「方法不存在」后退回 initialize
            var discover =
                    rpc(session, "1", "u-1", "{\"jsonrpc\":\"2.0\",\"id\":\"p\",\"method\":\"server/discover\"}");
            assertThat(discover.path("error").path("code").asInt()).isEqualTo(-32601);
            assertThat(discover.path("id").asString()).isEqualTo("p");
            var unknown = rpc(
                    session,
                    "2",
                    "u-1",
                    "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/call\",\"params\":{\"name\":\"nope\"}}");
            assertThat(unknown.path("error").path("code").asInt()).isEqualTo(-32602);
            var broken = JSON.readTree(bridge.handle(sessionId(session), user("u-1"), "{not json"));
            assertThat(broken.path("error").path("code").asInt()).isEqualTo(-32700);
        }
    }

    @Test
    void sessionBelongsToTheUserAndEndsWithTheCall() throws Exception {
        String id;
        try (var session = bridge.open(List.of(echoTool("echo_a")), user("u-1"))) {
            id = sessionId(session);
            var body = "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}";
            // 别的用户（即使知道会话 ID）和没有登录的请求都当作不存在
            assertThatThrownBy(() -> bridge.handle(id, user("u-2"), body))
                    .isInstanceOf(CliToolBridge.UnknownSessionException.class);
            assertThatThrownBy(() -> bridge.handle(id, null, body))
                    .isInstanceOf(CliToolBridge.UnknownSessionException.class);
            assertThatThrownBy(() -> bridge.handle("0".repeat(32), user("u-1"), body))
                    .isInstanceOf(CliToolBridge.UnknownSessionException.class);
            assertThat(bridge.handle(id, user("u-1"), body)).isNotNull();
        }
        // 对话结束后命令行（或别人）再回调也不行
        assertThatThrownBy(() -> bridge.handle(id, user("u-1"), "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"ping\"}"))
                .isInstanceOf(CliToolBridge.UnknownSessionException.class);
    }

    @Test
    void toolRunsInTheLanguageOfTheConversationAndFailuresAreReported() throws Exception {
        LocaleContextHolder.setLocale(Locale.JAPAN);
        CliToolBridge.Session session;
        try {
            var failing = new ToolCallback() {
                @Override
                public ToolDefinition getToolDefinition() {
                    return ToolDefinition.builder()
                            .name("boom")
                            .description("d")
                            .inputSchema("{}")
                            .build();
                }

                @Override
                public String call(String input) {
                    throw new IllegalStateException("secret internal detail");
                }
            };
            session = bridge.open(List.of(echoTool("echo_a"), failing), user("u-1"));
        } finally {
            LocaleContextHolder.resetLocaleContext();
        }
        try (session) {
            // MCP 请求在别的线程：语言取开启会话时的（Accept-Language 不会带过来）
            var call = rpc(
                    session,
                    "1",
                    "u-1",
                    "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"echo_a\",\"arguments\":{}}}");
            var text = JSON.readTree(
                    call.path("result").path("content").get(0).path("text").asString());
            assertThat(text.path("locale").asString()).isEqualTo("ja-JP");
            // 调用结束后线程的语言恢复
            assertThat(LocaleContextHolder.getLocale()).isEqualTo(Locale.getDefault());

            // 回调抛出的异常不把内部信息交给 AI
            var failed = rpc(
                    session,
                    "2",
                    "u-1",
                    "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/call\",\"params\":{\"name\":\"boom\",\"arguments\":{}}}");
            assertThat(failed.path("result").path("isError").asBoolean()).isTrue();
            assertThat(failed.toString()).doesNotContain("secret internal detail");
        }
    }

    @Test
    void callsInOneSessionRunOneAtATime() throws Exception {
        var running = new AtomicInteger();
        var maxRunning = new AtomicInteger();
        var slow = new ToolCallback() {
            @Override
            public ToolDefinition getToolDefinition() {
                return ToolDefinition.builder()
                        .name("slow")
                        .description("d")
                        .inputSchema("{}")
                        .build();
            }

            @Override
            public String call(String input) {
                maxRunning.accumulateAndGet(running.incrementAndGet(), Math::max);
                try {
                    Thread.sleep(100);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                running.decrementAndGet();
                return "{}";
            }
        };
        try (var session = bridge.open(List.of(slow), user("u-1"));
                var pool = Executors.newFixedThreadPool(4)) {
            var id = sessionId(session);
            var done = new CountDownLatch(4);
            for (int i = 0; i < 4; i++)
                pool.submit(() -> {
                    bridge.handle(
                            id,
                            user("u-1"),
                            "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"slow\",\"arguments\":{}}}");
                    done.countDown();
                });
            done.await();
        }
        // 回调里有计数、收集提案等共享状态，不能并发执行
        assertThat(maxRunning.get()).isEqualTo(1);
    }
}
