package com.sorark.raku.ai.chat;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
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
     * @param content AI 的回答（姓名为代号 [[P:...]]；下次请求时原样带回）
     * @param names 回答中代号对应的姓名（只用于画面显示）
     */
    public record ChatResponse(String content, Map<String, String> names) {}
}
