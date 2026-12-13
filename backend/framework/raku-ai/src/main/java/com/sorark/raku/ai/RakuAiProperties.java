package com.sorark.raku.ai;

import java.time.Duration;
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
 * @param cli 通过命令行工具（Claude Code 的 {@code claude -p}）调用 AI，代替 API Key 方式的模型
 */
@ConfigurationProperties("raku.ai")
public record RakuAiProperties(
        @DefaultValue("false") boolean enabled,
        @DefaultValue(AiPermissions.USE) String permission,
        @DefaultValue FormFill formFill,
        @DefaultValue Chat chat,
        @DefaultValue Report report,
        @DefaultValue Cli cli) {

    /**
     * @param maxTextLength 粘贴文字的最大字数（Excel 转换后的文字同样）
     * @param maxFileSize 附件（图片、PDF、Excel）的最大大小
     * @param fileTypes 可以附加的文件类型（MIME 类型）。Excel（.xlsx）在后台转为文字后交给模型
     * @param maxFields 一次最多填写的项目数
     * @param maxRows 读取多行（明细行）时最多的行数，超过的丢弃
     * @param model 填表使用的模型（如 claude-haiku-5-5）。从文字中读取项目是简单任务，可以用便宜、快的模型；
     *     为空时用模型 starter 的默认模型（如 spring.ai.anthropic.chat.model）
     */
    public record FormFill(
            @DefaultValue("20000") int maxTextLength,
            @DefaultValue("10MB") DataSize maxFileSize,

            @DefaultValue({
                "image/png",
                "image/jpeg",
                "image/gif",
                "image/webp",
                "application/pdf",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            })
            List<String> fileTypes,

            @DefaultValue("100") int maxFields,
            @DefaultValue("100") int maxRows,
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

    /**
     * 命令行方式：每次调用启动一个 {@code claude -p} 进程（约 2 秒），使用该命令行已登录的账号（订阅）或其环境变量中的认证，
     * 不需要 API Key。启用后框架提供的 {@code ChatModel} 优先于业务系统引入的 starter，所有 AI 功能（填表、筛选、报告、
     * 对话与工具）都走命令行。
     *
     * <p><b>只适合开发与小范围内部使用。</b>订阅账号是个人 / 席位的额度，不是服务器的服务账号；多人使用或常驻部署时
     * 应使用 API Key（Anthropic API、Bedrock 等）。命令行必须已安装并登录，运行用户的 HOME 下要有登录信息。
     *
     * @param enabled 是否使用命令行方式。默认关闭
     * @param command 命令（可执行文件及固定参数）。Windows 的 npm 安装版要写 {@code claude.cmd}
     * @param timeout 一次调用的最长时间，超时强制结束进程
     * @param maxConcurrency 同时运行的进程数上限（进程较重），超出的等待
     * @param extraArgs 追加到命令行末尾的参数（框架固定的参数之后），如 {@code --effort low}
     * @param oauthToken 订阅账号的长期令牌（在能登录的电脑上执行 {@code claude setup-token} 生成），以
     *     {@code CLAUDE_CODE_OAUTH_TOKEN} 传给命令行。设置后**完全不使用运行这台机器上的登录信息**：每次调用用一个空的
     *     配置目录（{@code CLAUDE_CONFIG_DIR}），并去掉环境中的 {@code ANTHROPIC_API_KEY} 等其他认证方式，所以换电脑只需带上
     *     这个令牌。<b>等同于账号的登录凭证</b>：只写在不提交的本地文件或密钥管理里，不要写进仓库。
     *     不设置时使用这台机器上已登录的命令行（或环境变量中的认证）
     * @param model 命令行方式默认使用的模型，别名（{@code haiku}、{@code sonnet}、{@code opus}）或完整的模型 ID（如
     *     {@code claude-sonnet-5-5}）。按功能指定的 {@code raku.ai.chat.model} / {@code report.model} /
     *     {@code form-fill.model} 优先于它；都不设置时用命令行自己的默认模型（随命令行版本和账号变化）
     * @param mcpBaseUrl 命令行回调本系统工具接口时使用的地址（到 {@code /api/ai/cli/mcp} 之前的部分）。
     *     默认 {@code http://127.0.0.1:<本机端口>}；有 context-path 或需要走其他地址时设置
     */
    public record Cli(
            @DefaultValue("false") boolean enabled,
            @DefaultValue("claude") List<String> command,
            @DefaultValue("120s") Duration timeout,
            @DefaultValue("4") int maxConcurrency,
            @DefaultValue List<String> extraArgs,
            String mcpBaseUrl,
            String oauthToken,
            String model) {

        /** 日志、配置查看中不输出令牌 */
        @Override
        public String toString() {
            return "Cli[enabled=%s, command=%s, timeout=%s, maxConcurrency=%d, extraArgs=%s, mcpBaseUrl=%s, model=%s, oauthToken=%s]"
                    .formatted(
                            enabled,
                            command,
                            timeout,
                            maxConcurrency,
                            extraArgs,
                            mcpBaseUrl,
                            model,
                            oauthToken == null || oauthToken.isBlank() ? "" : "******");
        }
    }
}
