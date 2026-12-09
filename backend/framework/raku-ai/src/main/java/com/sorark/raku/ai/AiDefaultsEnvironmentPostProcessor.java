package com.sorark.raku.ai;

import java.util.Map;
import org.springframework.boot.EnvironmentPostProcessor;
import org.springframework.boot.SpringApplication;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;

/**
 * AI 功能的默认配置（优先级最低，业务系统在 application.yaml 中设置同名项即可覆盖）。
 *
 * <p><b>提示缓存</b>（Anthropic）：对话每一轮都要重新发送系统提示和全部工具定义（工具多时有上万 token），而缓存读取的价格
 * 只有输入价的 1/10 到 1/20，所以默认打开。这里只是设置 Spring AI 的 Anthropic 配置项，框架本身不依赖 Anthropic 的类；
 * 没有引入 Anthropic starter（或用命令行方式）时这些配置项不会被使用。
 *
 * <ul>
 *   <li>{@code strategy=SYSTEM_AND_TOOLS}：给「最后一个工具定义」和「系统提示」加缓存标记。不缓存用户消息：对话中用户的消息很短，
 *       而报告草稿的用户消息是一次性的大块数据，缓存它只会多付写入费用
 *   <li>{@code multi-block-system-caching=true}：每条系统消息单独成块，只有第一块（固定的系统提示）带标记，第二块（今天的日期、
 *       语言、可打开的画面等随用户 / 日期变化的内容，见 {@code AiChatService}）不缓存，这样「工具定义 + 固定提示」可在所有用户之间共享
 * </ul>
 *
 * 不想缓存时设置 {@code spring.ai.anthropic.chat.options.cache-options.strategy=NONE}。缓存前缀太短（各模型的最小长度不同）
 * 时标记会被忽略，不产生费用。
 */
public class AiDefaultsEnvironmentPostProcessor implements EnvironmentPostProcessor {

    static final String SOURCE_NAME = "rakuAiDefaults";

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        environment
                .getPropertySources()
                .addLast(new MapPropertySource(
                        SOURCE_NAME,
                        Map.of(
                                "spring.ai.anthropic.chat.options.cache-options.strategy", "SYSTEM_AND_TOOLS",
                                "spring.ai.anthropic.chat.options.cache-options.multi-block-system-caching", "true")));
    }
}
