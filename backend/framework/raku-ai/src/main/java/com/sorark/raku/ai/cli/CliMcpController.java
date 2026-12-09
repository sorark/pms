package com.sorark.raku.ai.cli;

import com.sorark.raku.ai.RakuAiProperties;
import io.swagger.v3.oas.annotations.Hidden;
import jakarta.servlet.http.HttpServletRequest;
import java.net.InetAddress;
import java.net.UnknownHostException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * 命令行方式 AI 回调工具的 MCP 端点（见 {@link CliToolBridge}）。不属于业务接口：不出现在 OpenAPI 中，只在
 * {@code raku.ai.cli.enabled=true} 时注册。需要登录（框架的认证，令牌是为本次调用签发的）。
 */
@Hidden
@RestController
public class CliMcpController {

    private final CliToolBridge bridge;
    private final boolean checkLoopback;

    public CliMcpController(CliToolBridge bridge, RakuAiProperties.Cli config) {
        this.bridge = bridge;
        // 回调地址用默认的本机地址时，只接受来自本机、且没有经过代理转发的请求（命令行就在本机）
        this.checkLoopback = config.mcpBaseUrl() == null || config.mcpBaseUrl().isBlank();
    }

    @PostMapping(value = CliToolBridge.PATH + "/{sessionId}", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<String> message(
            @PathVariable String sessionId, @RequestBody String body, Authentication auth, HttpServletRequest request) {
        if (checkLoopback && (request.getHeader("X-Forwarded-For") != null || !loopback(request.getRemoteAddr())))
            return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
        try {
            var response = bridge.handle(sessionId, auth, body);
            return response == null ? ResponseEntity.accepted().build() : ResponseEntity.ok(response);
        } catch (CliToolBridge.UnknownSessionException e) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).build();
        }
    }

    /**
     * 命令行连接后会再用 GET 尝试打开服务器推送的流。不提供（工具调用不需要），明确返回 405，
     * 避免作为「不支持的请求方法」记成错误日志。
     */
    @GetMapping(CliToolBridge.PATH + "/{sessionId}")
    public ResponseEntity<Void> stream(@PathVariable String sessionId) {
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
                .header(HttpHeaders.ALLOW, "POST")
                .build();
    }

    private static boolean loopback(String address) {
        try {
            return InetAddress.getByName(address).isLoopbackAddress();
        } catch (UnknownHostException e) {
            return false;
        }
    }
}
