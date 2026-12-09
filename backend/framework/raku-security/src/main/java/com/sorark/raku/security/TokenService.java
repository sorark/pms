package com.sorark.raku.security;

import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;

/**
 * 签发 JWT：sub = 用户 ID，perms = 权限码。
 * 接口上用 @PreAuthorize("hasAuthority('user:edit')") 按权限码控制访问。
 */
public class TokenService {

    public static final String PERMISSIONS_CLAIM = "perms";

    private final JwtEncoder encoder;
    private final RakuSecurityProperties properties;

    public TokenService(JwtEncoder encoder, RakuSecurityProperties properties) {
        this.encoder = encoder;
        this.properties = properties;
    }

    public String issue(String subject, Collection<String> permissions) {
        return issue(subject, permissions, properties.jwtTtl());
    }

    /** 指定有效期（给只在一次处理中使用的令牌，如 AI 命令行工具回调本系统的接口） */
    public String issue(String subject, Collection<String> permissions, Duration ttl) {
        var now = Instant.now();
        var claims = JwtClaimsSet.builder()
                .issuer("raku")
                .subject(subject)
                .issuedAt(now)
                .expiresAt(now.plus(ttl))
                .claim(PERMISSIONS_CLAIM, List.copyOf(permissions))
                .build();
        var header = JwsHeader.with(MacAlgorithm.HS256).build();
        return encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }
}
