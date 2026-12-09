package com.sorark.sample.ai;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 测试用的假 {@code claude -p}（纯 Java，三个平台都能运行，不调用外部服务）：解析与真实命令行相同的参数，
 * 从标准输入读取提示，按提示中的指令返回与真实命令行相同结构的 JSON。
 *
 * <ul>
 *   <li>{@code @echo}：把收到的参数、标准输入、系统提示文件、工作目录里的文件、工作目录路径作为结果返回
 *   <li>{@code @fail}：以退出码 3 结束；{@code @error}：返回 is_error；{@code @notjson}：输出不是 JSON；{@code @sleep}：不返回
 *   <li>{@code @tool 名称 {参数JSON}}：与真实命令行一样，读取 --mcp-config，向 MCP 端点做 initialize、tools/list、
 *       tools/call，把工具返回的文字作为结果
 *   <li>其他：返回 {@code ok}
 * </ul>
 */
public class FakeCli {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    public static void main(String[] args) throws Exception {
        var stdin = new String(System.in.readAllBytes(), StandardCharsets.UTF_8);
        var cwd = Path.of("").toAbsolutePath();

        if (stdin.contains("@fail")) {
            System.err.println("fake cli failed");
            System.exit(3);
        }
        if (stdin.contains("@authfail")) {
            // 真实命令行令牌无效时：JSON 的 result 里是原因，退出码 1
            print(true, "Failed to authenticate. API Error: 401 OAuth access token is invalid.");
            System.exit(1);
        }
        if (stdin.contains("@sleep")) Thread.sleep(60_000);
        if (stdin.contains("@notjson")) {
            System.out.println("hello, this is not json");
            return;
        }
        if (stdin.contains("@error")) {
            print(true, "boom");
            return;
        }
        if (stdin.contains("@echo")) {
            var echo = JSON.createObjectNode();
            var list = echo.putArray("args");
            for (var a : args) list.add(a);
            echo.put("stdin", stdin);
            echo.put("cwd", cwd.toString());
            var env = echo.putObject("env");
            for (var key : List.of("CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_CONFIG_DIR", "ANTHROPIC_API_KEY"))
                env.put(key, System.getenv(key));
            var system = cwd.resolve("system.txt");
            echo.put("system", Files.exists(system) ? Files.readString(system) : null);
            var files = echo.putArray("files");
            try (var s = Files.list(cwd)) {
                s.map(p -> p.getFileName().toString()).sorted().forEach(files::add);
            }
            print(false, JSON.writeValueAsString(echo));
            return;
        }
        var tool = Pattern.compile("@tool (\\w+) (\\{.*})").matcher(stdin);
        if (tool.find()) {
            print(false, callTool(args, cwd, tool.group(1), tool.group(2)));
            return;
        }
        // 要求结构化输出（填表、筛选）：返回合法的空结果
        boolean structured = List.of(args).contains("--json-schema");
        print(false, structured ? "{\"values\":[]}" : "ok");
    }

    /** MCP 客户端：initialize → initialized → GET（流，应得到 405）→ tools/list → tools/call，返回工具结果的文字 */
    private static String callTool(String[] args, Path cwd, String name, String arguments) throws Exception {
        String configFile = null;
        for (int i = 0; i < args.length - 1; i++) if (args[i].equals("--mcp-config")) configFile = args[i + 1];
        if (configFile == null) throw new IllegalStateException("no --mcp-config");
        var server = JSON.readTree(Files.readString(cwd.resolve(configFile)))
                .path("mcpServers")
                .path("raku");
        var url = server.path("url").asString();
        var auth = server.path("headers").path("Authorization").asString();
        var http = HttpClient.newHttpClient();

        post(
                http,
                url,
                auth,
                "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"initialize\",\"params\":{\"protocolVersion\":\"2025-11-25\"}}");
        post(http, url, auth, "{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}");
        var get = http.send(
                HttpRequest.newBuilder(URI.create(url))
                        .header("Authorization", auth)
                        .GET()
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        if (get.statusCode() != 405) throw new IllegalStateException("GET should be 405 but was " + get.statusCode());
        var list = JSON.readTree(post(http, url, auth, "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/list\"}"));
        boolean offered = false;
        for (JsonNode t : list.path("result").path("tools"))
            offered |= t.path("name").asString().equals(name);
        if (!offered) throw new IllegalStateException("tool not offered: " + name + " in " + list);
        var call = JSON.readTree(post(
                http,
                url,
                auth,
                "{\"jsonrpc\":\"2.0\",\"id\":3,\"method\":\"tools/call\",\"params\":{\"name\":\"%s\",\"arguments\":%s}}"
                        .formatted(name, arguments)));
        return call.path("result").path("content").get(0).path("text").asString();
    }

    private static String post(HttpClient http, String url, String auth, String body)
            throws IOException, InterruptedException {
        var response = http.send(
                HttpRequest.newBuilder(URI.create(url))
                        .header("Authorization", auth)
                        .header("Content-Type", "application/json")
                        .header("Accept", "application/json, text/event-stream")
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() >= 300 && response.statusCode() != 202)
            throw new IllegalStateException("MCP request failed: " + response.statusCode());
        return response.body();
    }

    private static void print(boolean error, String result) {
        var out = JSON.createObjectNode();
        out.put("type", "result");
        out.put("subtype", error ? "error_during_execution" : "success");
        out.put("is_error", error);
        out.put("result", result);
        out.put("num_turns", 3);
        out.put("total_cost_usd", 0.001);
        var usage = out.putObject("usage");
        usage.put("input_tokens", 10).put("output_tokens", 5);
        usage.put("cache_read_input_tokens", 100).put("cache_creation_input_tokens", 1000);
        // 命令行内部的辅助步骤可能用到更小的模型，并且排在前面：主要模型是用量最多的那个
        var models = out.putObject("modelUsage");
        models.putObject("claude-haiku-5-5").put("inputTokens", 50).put("outputTokens", 5);
        models.putObject("claude-sonnet-5-5")
                .put("inputTokens", 10)
                .put("outputTokens", 5)
                .put("cacheReadInputTokens", 100)
                .put("cacheCreationInputTokens", 1000);
        System.out.println(JSON.writeValueAsString(out));
    }

    /** 测试里启动这个类的命令：当前 JVM + 测试类目录（只用到 JDK 和 Jackson，Jackson 随 classpath 传入） */
    public static List<String> command() {
        var javaBin = Path.of(System.getProperty("java.home"), "bin", "java").toString();
        var cp = new ArrayList<String>();
        for (var entry : System.getProperty("java.class.path").split(java.io.File.pathSeparator)) cp.add(entry);
        return List.of(javaBin, "-cp", String.join(java.io.File.pathSeparator, cp), FakeCli.class.getName());
    }
}
