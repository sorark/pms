package com.sorark.raku.core.i18n;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Objects;
import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

/**
 * 把框架各模块自带的文案（classpath 中的 raku/*messages.properties，如 raku/messages、raku/system-messages）
 * 追加到 spring.messages.basename。业务系统只需维护自己的 messages*.properties，同名 key 以业务系统为准。
 */
public class FrameworkMessagesEnvironmentPostProcessor implements EnvironmentPostProcessor {

    static final String PATTERN = "classpath*:raku/*messages.properties";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        var current = environment.getProperty("spring.messages.basename", "messages");
        var basenames = new LinkedHashSet<>(Arrays.asList(current.split("\\s*,\\s*")));
        try {
            for (var r : new PathMatchingResourcePatternResolver().getResources(PATTERN)) {
                var file = Objects.requireNonNull(r.getFilename());
                basenames.add("raku/" + file.substring(0, file.length() - ".properties".length()));
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        environment
                .getPropertySources()
                .addFirst(new MapPropertySource(
                        "rakuFrameworkMessages", Map.of("spring.messages.basename", String.join(",", basenames))));
    }
}
