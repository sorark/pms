package com.sorark.raku.core;

import com.sorark.raku.core.error.GlobalExceptionHandler;
import com.sorark.raku.core.i18n.I18nConfig;
import com.sorark.raku.core.i18n.Messages;
import com.sorark.raku.core.openapi.OpenApiConfig;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.context.annotation.Import;

/** 框架核心：统一错误响应、多语言、OpenAPI。业务系统引入 raku-core 依赖即自动生效。 */
@AutoConfiguration
@Import({I18nConfig.class, Messages.class, GlobalExceptionHandler.class, OpenApiConfig.class})
public class RakuCoreAutoConfiguration {}
