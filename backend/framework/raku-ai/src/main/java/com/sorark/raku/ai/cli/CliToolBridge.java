package com.sorark.raku.ai.cli;

import com.sorark.raku.ai.RakuAiProperties;
import com.sorark.raku.security.TokenService;
import java.security.SecureRandom;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.boot.web.server.context.WebServerInitializedEvent;
import org.springframework.context.ApplicationListener;
import org.springframework.context.i18n.LocaleContext;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

/**
 * 让命令行工具（{@code claude -p}）调用本系统的 AI 工具：把一次对话中的 {@link ToolCallback} 以 MCP（Streamable HTTP，
 * 只实现 {@code initialize / tools/list / tools/call}）暴露在 {@link #PATH} 下，命令行作为 MCP 客户端回调。
 *
 * <p>安全：
 *
 * <ul>
 *   <li>每次对话一个随机会话（128 位），结束即销毁；会话绑定发起对话的用户
 *   <li>回调带的是为该用户签发的短时效 JWT（只在这次调用期间有效，写在临时目录的配置文件里），所以接口走框架原有的认证，
 *       权限仍按数据库实时计算；会话的用户与令牌的用户不一致时按「不存在」处理
 *   <li>工具回调本身（权限过滤、敏感信息不发给 AI、提案收集）与 API 方式完全相同，这里只做协议转换
 * </ul>
 */
public class CliToolBridge implements ApplicationListener<WebServerInitializedEvent> {

    /** MCP 端点路径（后面接会话 ID） */
    public static final String PATH = "/api/ai/cli/mcp";

    /** MCP 服务器名；命令行里工具名为 mcp__raku__&lt;工具名&gt; */
    public static final String SERVER_NAME = "raku";

    private static final Logger log = LoggerFactory.getLogger(CliToolBridge.class);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final RakuAiProperties.Cli config;
    private final TokenService tokens;
    private final JsonMapper json;
    private final Map<String, Open> sessions = new ConcurrentHashMap<>();
    private volatile int localPort;

    public CliToolBridge(RakuAiProperties.Cli config, TokenService tokens, JsonMapper json) {
        this.config = config;
        this.tokens = tokens;
        this.json = json;
    }

    @Override
    public void onApplicationEvent(WebServerInitializedEvent event) {
        // 管理端口等其他服务器不是应用本身
        if (event.getApplicationContext().getServerNamespace() == null)
            localPort = event.getWebServer().getPort();
    }

    /** 一次对话期间的会话。close() 后命令行再回调会得到「不存在」 */
    public final class Session implements AutoCloseable {

        private final String id;
        private final String mcpConfig;

        private Session(String id, String mcpConfig) {
            this.id = id;
            this.mcpConfig = mcpConfig;
        }

        /** 传给命令行 --mcp-config 的 JSON（含回调地址和令牌，只写入临时目录的文件） */
        public String mcpConfig() {
            return mcpConfig;
        }

        @Override
        public void close() {
            sessions.remove(id);
        }
    }

    private record Open(String owner, Map<String, ToolCallback> tools, LocaleContext locale) {}

    /**
     * 为 {@code auth} 的用户开启会话。没有运行中的 Web 服务器（又没有配置 mcp-base-url）时命令行无法回调，抛出
     * {@link IllegalStateException}。
     */
    public Session open(List<ToolCallback> callbacks, Authentication auth) {
        if (auth == null) throw new IllegalStateException("AI tools need a signed-in user");
        var base = config.mcpBaseUrl();
        if (base == null || base.isBlank()) {
            if (localPort == 0)
                throw new IllegalStateException("No web server is running: set raku.ai.cli.mcp-base-url");
            base = "http://127.0.0.1:" + localPort;
        }
        var byName = new LinkedHashMap<String, ToolCallback>();
        for (var c : callbacks) byName.put(c.getToolDefinition().name(), c);
        var id = HexFormat.of().formatHex(randomBytes(16));
        var permissions = auth.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .toList();
        // 令牌有效期：一次调用的上限加一点余量（权限按数据库实时计算，令牌里的权限码只是形式）
        var token = tokens.issue(auth.getName(), permissions, config.timeout().plusSeconds(60));
        sessions.put(id, new Open(auth.getName(), byName, LocaleContextHolder.getLocaleContext()));

        var root = json.createObjectNode();
        var server = root.putObject("mcpServers").putObject(SERVER_NAME);
        server.put("type", "http");
        server.put("url", base.replaceAll("/+$", "") + PATH + "/" + id);
        server.putObject("headers").put("Authorization", "Bearer " + token);
        return new Session(id, json.writeValueAsString(root));
    }

    private static byte[] randomBytes(int n) {
        var b = new byte[n];
        RANDOM.nextBytes(b);
        return b;
    }

    /** 会话不存在、已结束或不属于调用者 */
    public static class UnknownSessionException extends RuntimeException {
        public UnknownSessionException() {
            super("unknown session", null, false, false);
        }
    }

    /**
     * 处理命令行发来的一条 JSON-RPC 消息。返回响应的 JSON；通知（没有 id）返回 null（HTTP 202）。
     *
     * @param caller 本次请求认证出的用户（接口经过框架的认证）
     */
    public String handle(String sessionId, Authentication caller, String body) {
        var session = sessions.get(sessionId);
        if (session == null || caller == null || !session.owner().equals(caller.getName()))
            throw new UnknownSessionException();

        JsonNode message;
        try {
            message = json.readTree(body);
        } catch (JacksonException e) {
            return error(null, -32700, "Parse error");
        }
        var idNode = message.get("id");
        var method = message.path("method").asString("");
        if (idNode == null || idNode.isNull()) return null; // notifications/initialized 等：不需要响应
        return switch (method) {
            case "initialize" -> result(idNode, initialize(message.path("params")));
            case "ping" -> result(idNode, json.createObjectNode());
            case "tools/list" -> result(idNode, listTools(session));
            case "tools/call" -> callTool(idNode, session, message.path("params"));
            // 例如命令行最先探测的 server/discover：按协议返回「方法不存在」，命令行会退回到 initialize
            default -> error(idNode, -32601, "Method not found: " + method);
        };
    }

    private ObjectNode initialize(JsonNode params) {
        var res = json.createObjectNode();
        // 客户端要求的协议版本原样返回（只用到 tools，各版本通用）
        res.put("protocolVersion", params.path("protocolVersion").asString("2025-06-18"));
        res.putObject("capabilities").putObject("tools");
        res.putObject("serverInfo").put("name", "raku").put("version", "1");
        return res;
    }

    private ObjectNode listTools(Open session) {
        var res = json.createObjectNode();
        var list = res.putArray("tools");
        for (var cb : session.tools().values()) {
            var def = cb.getToolDefinition();
            var tool = list.addObject();
            tool.put("name", def.name());
            tool.put("description", def.description());
            tool.set("inputSchema", json.readTree(def.inputSchema()));
        }
        return res;
    }

    private String callTool(JsonNode id, Open session, JsonNode params) {
        var callback = session.tools().get(params.path("name").asString(""));
        if (callback == null) return error(id, -32602, "Unknown tool");
        var arguments = params.has("arguments") ? params.get("arguments").toString() : "{}";
        String text;
        boolean failed = false;
        // 回调内部有计数、收集提案等共享状态，同一会话的调用串行执行；语言用发起对话时的
        synchronized (session) {
            LocaleContextHolder.setLocaleContext(session.locale());
            try {
                text = callback.call(arguments);
            } catch (RuntimeException e) {
                log.warn("AI tool {} failed", callback.getToolDefinition().name(), e);
                text = "{\"error\":\"The tool failed. Tell the user it is not available now.\"}";
                failed = true;
            } finally {
                LocaleContextHolder.resetLocaleContext();
            }
        }
        var res = json.createObjectNode();
        res.putArray("content").addObject().put("type", "text").put("text", text);
        res.put("isError", failed);
        return result(id, res);
    }

    private String result(JsonNode id, JsonNode result) {
        var msg = json.createObjectNode();
        msg.put("jsonrpc", "2.0");
        msg.set("id", id);
        msg.set("result", result);
        return json.writeValueAsString(msg);
    }

    private String error(JsonNode id, int code, String message) {
        var msg = json.createObjectNode();
        msg.put("jsonrpc", "2.0");
        if (id == null) msg.putNull("id");
        else msg.set("id", id);
        msg.putObject("error").put("code", code).put("message", message);
        return json.writeValueAsString(msg);
    }
}
