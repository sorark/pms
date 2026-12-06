package com.sorark.raku.security;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 鉴权配置（前缀 raku.security）。
 *
 * @param jwtSecret HMAC 密钥，至少 32 字节
 * @param jwtTtl token 有效期，默认 12 小时
 * @param publicPaths 业务系统额外的免登录路径（框架默认路径见 {@link #DEFAULT_PUBLIC_PATHS}）
 */
@ConfigurationProperties("raku.security")
public record RakuSecurityProperties(String jwtSecret, Duration jwtTtl, List<String> publicPaths) {

    public static final List<String> DEFAULT_PUBLIC_PATHS = List.of(
            "/api/auth/login",
            // 设置密码画面（不登录，令牌即凭证）
            "/api/auth/password-policy",
            "/api/auth/password-link",
            "/api/auth/password-link/verify",
            "/v3/api-docs/**",
            "/swagger-ui.html",
            "/swagger-ui/**",
            "/actuator/health",
            "/error");

    public RakuSecurityProperties {
        if (jwtTtl == null) jwtTtl = Duration.ofHours(12);
        if (publicPaths == null) publicPaths = List.of();
    }

    List<String> allPublicPaths() {
        var all = new ArrayList<>(DEFAULT_PUBLIC_PATHS);
        all.addAll(publicPaths);
        return all;
    }
}
