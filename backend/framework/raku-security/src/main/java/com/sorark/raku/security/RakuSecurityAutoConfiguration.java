package com.sorark.raku.security;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import com.sorark.raku.core.RakuCoreAutoConfiguration;
import com.sorark.raku.core.i18n.Messages;
import java.nio.charset.StandardCharsets;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.web.SecurityFilterChain;
import tools.jackson.databind.json.JsonMapper;

/**
 * 框架鉴权：无状态 JWT（Authorization: Bearer），权限码来自 token 的 perms 声明。
 * 业务系统引入 raku-security 即生效，配置项见 {@link RakuSecurityProperties}；
 * 需要完全自定义时，声明自己的 SecurityFilterChain Bean 即可覆盖。
 */
// 先于 Spring Boot 默认的安全配置注册，使其自动退让
@AutoConfiguration(
        after = RakuCoreAutoConfiguration.class,
        beforeName = {
            "org.springframework.boot.security.autoconfigure.web.servlet.ServletWebSecurityAutoConfiguration",
            "org.springframework.boot.security.autoconfigure.actuate.web.servlet.ManagementWebSecurityAutoConfiguration",
            "org.springframework.boot.security.autoconfigure.UserDetailsServiceAutoConfiguration"
        })
@EnableMethodSecurity
@EnableConfigurationProperties(RakuSecurityProperties.class)
@Import(SecurityExceptionAdvice.class)
public class RakuSecurityAutoConfiguration {

    @Bean
    JsonSecurityErrorHandler jsonSecurityErrorHandler(Messages messages, JsonMapper jsonMapper) {
        return new JsonSecurityErrorHandler(messages, jsonMapper);
    }

    @Bean
    @ConditionalOnMissingBean
    SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            JsonSecurityErrorHandler errorHandler,
            RakuSecurityProperties properties,
            JwtAuthenticationConverter jwtAuthenticationConverter) {
        http.csrf(csrf -> csrf.disable()) // 纯 token 鉴权，不使用 cookie，无 CSRF 风险
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(
                        auth -> auth.requestMatchers(properties.allPublicPaths().toArray(String[]::new))
                                .permitAll()
                                .anyRequest()
                                .authenticated())
                .oauth2ResourceServer(
                        oauth -> oauth.jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter))
                                .authenticationEntryPoint(errorHandler)
                                .accessDeniedHandler(errorHandler))
                .exceptionHandling(e -> e.authenticationEntryPoint(errorHandler).accessDeniedHandler(errorHandler));
        return http.build();
    }

    /** 默认：权限码取自 token 的 perms 声明。raku-system 会替换为按数据库角色计算 */
    @Bean
    @ConditionalOnMissingBean
    JwtAuthenticationConverter jwtAuthenticationConverter() {
        var authorities = new JwtGrantedAuthoritiesConverter();
        authorities.setAuthoritiesClaimName(TokenService.PERMISSIONS_CLAIM);
        authorities.setAuthorityPrefix("");
        var converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(authorities);
        return converter;
    }

    private static SecretKeySpec key(RakuSecurityProperties properties) {
        var secret = properties.jwtSecret();
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("raku.security.jwt-secret must be set and at least 32 bytes");
        }
        return new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }

    @Bean
    @ConditionalOnMissingBean
    JwtEncoder jwtEncoder(RakuSecurityProperties properties) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(key(properties)));
    }

    @Bean
    @ConditionalOnMissingBean
    JwtDecoder jwtDecoder(RakuSecurityProperties properties) {
        return NimbusJwtDecoder.withSecretKey(key(properties))
                .macAlgorithm(MacAlgorithm.HS256)
                .build();
    }

    @Bean
    TokenService tokenService(JwtEncoder encoder, RakuSecurityProperties properties) {
        return new TokenService(encoder, properties);
    }

    @Bean
    @ConditionalOnMissingBean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }
}
