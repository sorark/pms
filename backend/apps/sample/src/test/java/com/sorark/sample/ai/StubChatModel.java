package com.sorark.sample.ai;

import java.util.ArrayList;
import java.util.List;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.model.tool.StructuredOutputChatOptions;

/** 测试用的模型：不调用外部服务，记录收到的提示并返回预先设定的回答。 */
public class StubChatModel implements ChatModel {

    public final List<Prompt> prompts = new ArrayList<>();
    public String reply = "{\"values\":[]}";
    public RuntimeException failure;

    @Override
    public ChatResponse call(Prompt prompt) {
        prompts.add(prompt);
        if (failure != null) throw failure;
        return new ChatResponse(List.of(new Generation(new AssistantMessage(reply))));
    }

    /** 与 Claude 等一样支持结构化输出（JSON Schema） */
    @Override
    public ChatOptions getDefaultOptions() {
        return StructuredOutputChatOptions.builder().model("stub").build();
    }

    public Prompt lastPrompt() {
        return prompts.getLast();
    }

    public void reset() {
        prompts.clear();
        reply = "{\"values\":[]}";
        failure = null;
    }
}
