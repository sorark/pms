package com.sorark.raku.core;

import com.sorark.raku.core.error.GlobalExceptionHandler;
import com.sorark.raku.core.i18n.I18nConfig;
import com.sorark.raku.core.i18n.Messages;
import com.sorark.raku.core.money.Currencies;
import com.sorark.raku.core.money.MoneyJacksonModule;
import com.sorark.raku.core.money.MoneySettingsController;
import com.sorark.raku.core.money.RakuMoneyProperties;
import com.sorark.raku.core.openapi.OpenApiConfig;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;

/** 框架核心：统一错误响应、多语言、OpenAPI、金额序列化。业务系统引入 raku-core 依赖即自动生效。 */
@AutoConfiguration
@Import({
    I18nConfig.class,
    Messages.class,
    GlobalExceptionHandler.class,
    OpenApiConfig.class,
    MoneySettingsController.class
})
@EnableConfigurationProperties(RakuMoneyProperties.class)
public class RakuCoreAutoConfiguration {

    /** 系统启用的币种（raku.money.currencies） */
    @Bean
    @ConditionalOnMissingBean
    Currencies currencies(RakuMoneyProperties properties) {
        return new Currencies(properties);
    }

    /** BigDecimal 在 JSON 中输出为字符串（Spring Boot 自动注册 JacksonModule 类型的 Bean） */
    @Bean
    @ConditionalOnMissingBean
    MoneyJacksonModule moneyJacksonModule() {
        return new MoneyJacksonModule();
    }
}
