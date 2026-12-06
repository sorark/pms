package com.sorark.raku.ai;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;
import org.springframework.util.unit.DataSize;

/**
 * AI 功能配置（raku.ai.*）。使用的模型由业务系统引入的 Spring AI starter 决定（如
 * spring-ai-starter-model-anthropic，配置在 spring.ai.anthropic.*）。
 *
 * @param enabled 是否启用 AI 功能。默认关闭：数据会发送给外部的模型服务，由各系统明确开启。
 *     开启但没有可用的模型（未引入 starter）时同样视为关闭
 * @param permission 使用 AI 功能需要的权限码，默认 system:ai:use；空字符串为登录即可
 * @param formFill 粘贴内容填表
 * @param chat 对话
 * @param report 报告草稿
 */
@ConfigurationProperties("raku.ai")
public record RakuAiProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue(AiPermissions.USE) String permission,
        @DefaultValue FormFill formFill,
        @DefaultValue Chat chat,
        @DefaultValue Report report) {

    /**
     * @param maxTextLength 粘贴文字的最大字数
     * @param maxFileSize 附件（图片、PDF）的最大大小
     * @param fileTypes 可以附加的文件类型（MIME 类型）
     * @param maxFields 一次最多填写的项目数
     * @param model 填表使用的模型（如 claude-haiku-5-5）。从文字中读取项目是简单任务，可以用便宜、快的模型；
     *     为空时用模型 starter 的默认模型（如 spring.ai.anthropic.chat.model）
     */
    public record FormFill(
            @DefaultValue("20000") int maxTextLength,
            @DefaultValue("10MB") DataSize maxFileSize,

            @DefaultValue({"image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf"})
            List<String> fileTypes,

            @DefaultValue("100") int maxFields,
            String model) {}

    /**
     * @param enabled 是否提供对话（AI 助手）。raku.ai.enabled 为 false 时无效
     * @param maxMessages 每次发送的最近对话条数（更早的不发送）
     * @param maxMessageLength 一条消息的最大字数
     * @param maxToolCalls 一次回答中最多查询几次
     * @param model 对话使用的模型；为空时用模型 starter 的默认模型
     */
    public record Chat(
            @DefaultValue("true") boolean enabled,
            @DefaultValue("20") int maxMessages,
            @DefaultValue("4000") int maxMessageLength,
            @DefaultValue("10") int maxToolCalls,
            String model) {}

    /**
     * @param maxDataLength 发给 AI 的数据（JSON）的最大字数，超过时报错（请缩小期间等）
     * @param model 报告使用的模型；为空时用模型 starter 的默认模型
     */
    public record Report(@DefaultValue("200000") int maxDataLength, String model) {}
}
