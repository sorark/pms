package com.sorark.raku.ai;

import com.sorark.raku.ai.action.AiAction;
import com.sorark.raku.ai.action.AiActionService;
import com.sorark.raku.ai.chat.AiChatService;
import com.sorark.raku.ai.cli.CliChatModel;
import com.sorark.raku.ai.cli.CliMcpController;
import com.sorark.raku.ai.cli.CliToolBridge;
import com.sorark.raku.ai.formfill.FormFillService;
import com.sorark.raku.ai.report.AiReport;
import com.sorark.raku.ai.report.AiReportJob;
import com.sorark.raku.ai.report.AiReportService;
import com.sorark.raku.ai.tool.AiTool;
import com.sorark.raku.ai.tools.ApprovalSearchTool;
import com.sorark.raku.ai.tools.ProcessApprovalAction;
import com.sorark.raku.security.TokenService;
import com.sorark.raku.system.RakuSystemAutoConfiguration;
import com.sorark.raku.system.RakuSystemProperties;
import com.sorark.raku.system.approval.ApprovalService;
import com.sorark.raku.system.job.JobService;
import jakarta.validation.Validator;
import java.security.SecureRandom;
import java.time.Clock;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.model.tool.ToolCallingManager;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.AutoConfiguration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import tools.jackson.databind.json.JsonMapper;

/**
 * AI 功能（粘贴内容填表等）。业务系统引入 raku-ai 和一个 Spring AI 的模型 starter，并设置
 * {@code raku.ai.enabled=true} 即可使用；框架只依赖 Spring AI 的通用接口（{@link ChatModel}），不绑定模型厂商。
 */
@AutoConfiguration(after = RakuSystemAutoConfiguration.class)
@EnableConfigurationProperties(RakuAiProperties.class)
@Import(AiController.class)
public class RakuAiAutoConfiguration {

    /**
     * 命令行方式（{@code raku.ai.cli.enabled=true}）：框架自带 {@link ChatModel}，优先于业务系统引入的 starter，
     * 不需要 API Key。只适合开发与小范围内部使用，见 {@link RakuAiProperties.Cli}。
     */
    @Configuration(proxyBeanMethods = false)
    @ConditionalOnProperty(prefix = "raku.ai.cli", name = "enabled", havingValue = "true")
    static class CliConfiguration {

        @Bean
        @ConditionalOnMissingBean
        CliToolBridge cliToolBridge(RakuAiProperties properties, TokenService tokens, JsonMapper jsonMapper) {
            return new CliToolBridge(properties.cli(), tokens, jsonMapper);
        }

        @Bean
        @Primary
        CliChatModel cliChatModel(RakuAiProperties properties, JsonMapper jsonMapper, CliToolBridge bridge) {
            return new CliChatModel(properties.cli(), jsonMapper, bridge);
        }

        /** 命令行回调本系统工具的 MCP 端点 */
        @Bean
        CliMcpController cliMcpController(RakuAiProperties properties, CliToolBridge bridge) {
            return new CliMcpController(bridge, properties.cli());
        }
    }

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

    /** 框架自带的工具：查询承认申请 */
    @Bean
    @ConditionalOnMissingBean
    ApprovalSearchTool approvalSearchTool(ApprovalService approvals) {
        return new ApprovalSearchTool(approvals);
    }

    /** 框架自带的提案：承认、差し戻し、却下 */
    @Bean
    @ConditionalOnMissingBean
    ProcessApprovalAction processApprovalAction(ApprovalService approvals, MessageSource messageSource) {
        return new ProcessApprovalAction(approvals, messageSource);
    }

    /** 执行用户确认的提案。提案是所有 {@link AiAction} Bean（框架自带 + 业务系统） */
    @Bean
    @ConditionalOnMissingBean
    AiActionService aiActionService(ObjectProvider<AiAction<?>> actions, JsonMapper jsonMapper, Validator validator) {
        return new AiActionService(actions.orderedStream().toList(), jsonMapper, validator);
    }

    /** AI 报告草稿。报告是所有 {@link AiReport} Bean */
    @Bean
    @ConditionalOnMissingBean
    AiReportService aiReportService(
            ObjectProvider<AiReport<?>> reports,
            JsonMapper jsonMapper,
            Validator validator,
            ObjectProvider<JobService> jobs) {
        return new AiReportService(reports.orderedStream().toList(), jsonMapper, validator, jobs);
    }

    @Bean
    AiReportJob aiReportJob(
            AiReportService reports,
            AiAccess access,
            RakuAiProperties properties,
            RakuSystemProperties systemProperties,
            JsonMapper jsonMapper,
            Clock clock) {
        return new AiReportJob(reports, access, properties, systemProperties, jsonMapper, clock, randomKey());
    }

    private static byte[] randomKey() {
        var key = new byte[32];
        new SecureRandom().nextBytes(key);
        return key;
    }

    /**
     * 对话。工具是所有 {@link AiTool} Bean（框架自带 + 业务系统）。姓名代号的密钥每次启动随机生成
     * （代号只在一次对话中使用，多台服务器时代号不同，但每次回答都附带对应的姓名，不影响显示）。
     */
    @Bean
    @ConditionalOnMissingBean
    AiChatService aiChatService(
            ObjectProvider<AiTool<?>> tools,
            AiActionService actions,
            RakuAiProperties properties,
            RakuSystemProperties systemProperties,
            JsonMapper jsonMapper,
            MessageSource messageSource,
            Clock clock,
            ObjectProvider<ToolCallingManager> toolCalling) {
        var key = randomKey();
        return new AiChatService(
                tools.orderedStream().toList(),
                actions,
                properties,
                systemProperties,
                jsonMapper,
                messageSource,
                clock,
                toolCalling.getIfAvailable(() -> ToolCallingManager.builder().build()),
                key);
    }
}
