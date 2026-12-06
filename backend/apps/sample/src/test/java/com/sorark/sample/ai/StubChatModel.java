package com.sorark.sample.ai;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.model.tool.StructuredOutputChatOptions;
import org.springframework.ai.model.tool.ToolCallingChatOptions;
import org.springframework.ai.tool.ToolCallback;

/**
 * 测试用的模型：不调用外部服务，记录收到的提示并返回预先设定的回答。
 *
 * <p>设置了 {@link #toolCalls} 时，与真实模型一样在回答前调用提示中提供的工具（同一线程），结果记在 {@link #toolResults}。
 */
public class StubChatModel implements ChatModel {

    public record ToolCall(String name, String arguments) {}

    public final List<Prompt> prompts = new ArrayList<>();
    public final List<ToolCall> toolCalls = new ArrayList<>();
    /** 工具名 → 结果（JSON），按调用顺序 */
    public final List<Map.Entry<String, String>> toolResults = new ArrayList<>();

    public String reply = "{\"values\":[]}";
    /** 设置时用它生成回答（可以引用工具结果） */
    public java.util.function.Supplier<String> answer;

    public RuntimeException failure;
    /** true 时默认选项支持工具（对话），否则支持结构化输出（填表） */
    public boolean toolCalling;

    @Override
    public ChatResponse call(Prompt prompt) {
        prompts.add(prompt);
        if (failure != null) throw failure;
        for (var call : toolCalls) {
            var callback = toolCallbacks(prompt).stream()
                    .filter(c -> c.getToolDefinition().name().equals(call.name()))
                    .findFirst()
                    .orElseThrow(() -> new IllegalStateException("tool not offered: " + call.name()));
            toolResults.add(Map.entry(call.name(), callback.call(call.arguments())));
        }
        var text = answer != null ? answer.get() : reply;
        return new ChatResponse(List.of(new Generation(new AssistantMessage(text))));
    }

    public static List<ToolCallback> toolCallbacks(Prompt prompt) {
        return prompt.getOptions() instanceof ToolCallingChatOptions o ? o.getToolCallbacks() : List.of();
    }

    @Override
    public ChatOptions getDefaultOptions() {
        if (toolCalling) return ToolCallingChatOptions.builder().model("stub").build();
        // 与 Claude 等一样支持结构化输出（JSON Schema）
        return StructuredOutputChatOptions.builder().model("stub").build();
    }

    public Prompt lastPrompt() {
        return prompts.getLast();
    }

    public String lastToolResult() {
        return toolResults.getLast().getValue();
    }

    public void reset() {
        prompts.clear();
        toolCalls.clear();
        toolResults.clear();
        reply = "{\"values\":[]}";
        failure = null;
        answer = null;
        toolCalling = false;
    }
}
