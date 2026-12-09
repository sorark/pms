package com.sorark.sample.ai;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Function;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 测试用的假 Anthropic Messages API（JDK 自带的 HttpServer）：记录收到的请求体，按设定的函数返回响应。
 * 让真实的 Spring AI {@code AnthropicChatModel}（厂商 SDK）走完整流程，检查实际发出的请求（如提示缓存的标记），
 * 不调用外部服务。
 */
public class FakeAnthropicServer implements AutoCloseable {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private final HttpServer server;
    /** 收到的请求体（解析后），按到达顺序 */
    public final List<JsonNode> requests = new CopyOnWriteArrayList<>();
    /** 请求 → 响应的 content 数组和 stop_reason；默认直接回答 "ok" */
    public volatile Function<JsonNode, Reply> handler = request -> Reply.text("ok");

    public record Reply(
            String contentJson, String stopReason, int inputTokens, int outputTokens, int cacheRead, int cacheWrite) {

        public static Reply text(String text) {
            return new Reply("[{\"type\":\"text\",\"text\":%s}]".formatted(quote(text)), "end_turn", 100, 10, 0, 0);
        }

        public static Reply toolUse(String name, String inputJson) {
            return new Reply(
                    "[{\"type\":\"tool_use\",\"id\":\"toolu_1\",\"name\":\"%s\",\"input\":%s}]"
                            .formatted(name, inputJson),
                    "tool_use",
                    100,
                    10,
                    0,
                    0);
        }

        public Reply withUsage(int input, int output, int cacheRead, int cacheWrite) {
            return new Reply(contentJson, stopReason, input, output, cacheRead, cacheWrite);
        }

        private static String quote(String s) {
            return JSON.writeValueAsString(s);
        }
    }

    public FakeAnthropicServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/messages", exchange -> {
            var body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            var request = JSON.readTree(body);
            requests.add(request);
            var reply = handler.apply(request);
            var response = """
                    {"id":"msg_%d","type":"message","role":"assistant","model":"fake","content":%s,
                     "stop_reason":"%s","stop_sequence":null,
                     "usage":{"input_tokens":%d,"output_tokens":%d,"cache_read_input_tokens":%d,"cache_creation_input_tokens":%d}}""".formatted(
                            requests.size(),
                            reply.contentJson(),
                            reply.stopReason(),
                            reply.inputTokens(),
                            reply.outputTokens(),
                            reply.cacheRead(),
                            reply.cacheWrite());
            var bytes = response.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
    }

    public String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @Override
    public void close() {
        server.stop(0);
    }
}
