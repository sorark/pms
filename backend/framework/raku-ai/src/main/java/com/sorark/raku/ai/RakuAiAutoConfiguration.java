package com.sorark.raku.ai;

import com.sorark.raku.ai.formfill.FormFillService;
import com.sorark.raku.system.RakuSystemAutoConfiguration;
import com.sorark.raku.system.RakuSystemProperties;
import java.time.Clock;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import tools.jackson.databind.json.JsonMapper;

/**
 * AI 功能（粘贴内容填表等）。业务系统引入 raku-ai 和一个 Spring AI 的模型 starter，并设置
 * {@code raku.ai.enabled=true} 即可使用；框架只依赖 Spring AI 的通用接口（{@link ChatModel}），不绑定模型厂商。
 */
@AutoConfiguration(after = RakuSystemAutoConfiguration.class)
@EnableConfigurationProperties(RakuAiProperties.class)
@Import(AiController.class)
public class RakuAiAutoConfiguration {

    @Bean
    AiPermissions aiPermissions() {
        return new AiPermissions();
    }

    @Bean
    @ConditionalOnMissingBean
    AiAccess aiAccess(RakuAiProperties properties, ObjectProvider<ChatModel> chatModel) {
        return new AiAccess(properties, chatModel);
    }

    @Bean
    @ConditionalOnMissingBean
    FormFillService formFillService(
            RakuAiProperties properties, RakuSystemProperties systemProperties, JsonMapper jsonMapper, Clock clock) {
        return new FormFillService(properties, systemProperties, jsonMapper, clock);
    }
}
