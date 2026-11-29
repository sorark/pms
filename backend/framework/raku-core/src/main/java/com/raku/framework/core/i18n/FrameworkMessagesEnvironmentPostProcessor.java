package com.raku.framework.core.i18n;

import java.util.Map;
import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * 把框架自带的文案（raku/messages*.properties）追加到 spring.messages.basename。
 * 业务系统只需维护自己的 messages*.properties，同名 key 以业务系统为准。
 */
public class FrameworkMessagesEnvironmentPostProcessor implements EnvironmentPostProcessor {

    static final String FRAMEWORK_BASENAME = "raku/messages";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        var current = environment.getProperty("spring.messages.basename", "messages");
        if (current.contains(FRAMEWORK_BASENAME)) return;
        environment
                .getPropertySources()
                .addFirst(new MapPropertySource(
                        "rakuFrameworkMessages",
                        Map.of("spring.messages.basename", current + "," + FRAMEWORK_BASENAME)));
    }
}
