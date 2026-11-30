package com.sorark.raku.core.openapi;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.media.StringSchema;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Currency;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springdoc.core.utils.SpringDocUtils;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;

/**
 * 接口文档：/swagger-ui.html；OpenAPI JSON：/v3/api-docs（前端据此生成 TypeScript 类型）。
 * 标题取 spring.application.name，Bearer JWT 鉴权。
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnClass(OpenAPI.class)
public class OpenApiConfig {

    private static final String BEARER = "bearer";

    static {
        // 与 MoneyJacksonModule 一致：金额在接口中为字符串，生成的前端类型为 string
        SpringDocUtils.getConfig()
                .replaceWithSchema(
                        BigDecimal.class, new StringSchema().format("decimal").example("12345.67"))
                .replaceWithSchema(
                        Currency.class, new StringSchema().pattern("^[A-Z]{3}$").example("JPY"));
    }

    @Bean
    @ConditionalOnMissingBean
    OpenAPI rakuOpenApi(Environment env) {
        return new OpenAPI()
                .info(new Info()
                        .title(env.getProperty("spring.application.name", "Raku"))
                        .version("v1"))
                .components(new Components()
                        .addSecuritySchemes(
                                BEARER,
                                new SecurityScheme()
                                        .type(SecurityScheme.Type.HTTP)
                                        .scheme(BEARER)
                                        .bearerFormat("JWT")))
                .addSecurityItem(new SecurityRequirement().addList(BEARER));
    }

    /**
     * 未声明 required 的结构（即响应体），默认所有字段必有；
     * 可能为空的字段用 @Schema(nullable = true) 标注，生成的前端类型才会是可选。
     */
    @Bean
    OpenApiCustomizer responseFieldsRequiredByDefault() {
        return openApi -> {
            if (openApi.getComponents() == null || openApi.getComponents().getSchemas() == null) return;
            for (Schema<?> schema : openApi.getComponents().getSchemas().values()) {
                if (schema.getProperties() == null || schema.getRequired() != null) continue;
                var required = new ArrayList<String>();
                schema.getProperties().forEach((name, prop) -> {
                    boolean nullable = Boolean.TRUE.equals(prop.getNullable())
                            || (prop.getTypes() != null && prop.getTypes().contains("null"));
                    if (!nullable) required.add(name);
                });
                schema.setRequired(required);
            }
        };
    }
}
