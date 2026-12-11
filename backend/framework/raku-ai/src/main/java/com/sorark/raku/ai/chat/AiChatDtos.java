package com.sorark.raku.ai.chat;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import com.sorark.raku.ai.action.AiProposal.AiChange;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public final class AiChatDtos {

    private AiChatDtos() {}

    public enum ChatRole {
        USER,
        ASSISTANT;

        @JsonValue
        public String value() {
            return name().toLowerCase(Locale.ROOT);
        }

        @JsonCreator
        public static ChatRole from(String value) {
            return valueOf(value.toUpperCase(Locale.ROOT));
        }
    }

    /**
     * 对话中的一条消息。AI 的回答要原样（含姓名代号 [[P:...]]）带回，不要换成姓名。
     */
    public record ChatMessage(
            @NotNull ChatRole role, @NotBlank String content) {}

    /** 当前用户可以打开的画面（菜单），AI 回答「在哪里做」时用 */
    public record ChatScreen(
            @NotBlank @Size(max = 100) String title,
            @NotBlank @Size(max = 200) String path) {}

    /**
     * @param messages 对话（最后一条是用户的新消息）
     * @param screens 当前用户可以打开的画面
     */
    public record ChatRequest(
            @NotEmpty @Valid List<ChatMessage> messages,
            @Valid @Size(max = 200) List<ChatScreen> screens) {}

    /**
     * 修改的提案：用户确认后，前端把 params 原样发送到 POST /api/ai/actions/{action}。
     *
     * @param title 标题（显示给用户）
     * @param changes 变更内容
     * @param params 执行时的参数
     */
    public record ChatProposal(
            String action,
            String title,
            List<AiChange> changes,

            @Schema(additionalPropertiesSchema = Object.class)
            Map<String, Object> params) {}

    /**
     * 回答中的图表（数字来自工具的统计结果，不是 AI 生成的）。
     *
     * @param unit 单位，可为空
     * @param series 各系列的值与 categories 一一对应（金额等为字符串），null 为没有数据
     */
    public record ChatChart(
            String title, @Schema(nullable = true) String unit, List<String> categories, List<ChatSeries> series) {}

    /** @param values 与 categories 一一对应，null 为没有数据 */
    public record ChatSeries(
            String name,

            @ArraySchema(schema = @Schema(type = "string", nullable = true))
            List<BigDecimal> values) {}

    /**
     * @param content AI 的回答（姓名为代号 [[P:...]]；下次请求时原样带回）
     * @param names 回答中代号对应的姓名（只用于画面显示）
     * @param proposals 本次回答中 AI 提出的修改（用户确认后才执行）
     * @param charts 回答中 [[chart:ID]] 对应的图表
     * @param queries 回答时工具执行的查询（如 SQL），供用户确认数字的来源
     */
    public record ChatResponse(
            String content,
            Map<String, String> names,
            List<ChatProposal> proposals,
            Map<String, ChatChart> charts,
            List<ChatQuery> queries) {}

    /**
     * 工具执行的查询。
     *
     * @param title 查询的目的
     * @param query 执行的查询（SQL 等）
     */
    public record ChatQuery(String title, String query) {}
}
