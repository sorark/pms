package com.sorark.raku.ai.cli;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.ai.model.tool.StructuredOutputChatOptions;
import org.springframework.ai.model.tool.ToolCallingChatOptions;
import org.springframework.ai.tool.ToolCallback;

/**
 * 命令行模型（{@link CliChatModel}）的选项：模型名、可调用的工具、结构化输出的 JSON Schema。
 *
 * <p>同时实现 {@link ToolCallingChatOptions} 与 {@link StructuredOutputChatOptions}，框架的 AI 功能
 * （对话用工具、填表用结构化输出）都按这两个通用接口取用，与厂商无关。温度等采样参数命令行工具不支持，一律为 null。
 */
public final class CliChatOptions implements ToolCallingChatOptions, StructuredOutputChatOptions {

    private final String model;
    private final List<ToolCallback> toolCallbacks;
    private final Map<String, Object> toolContext;
    private final String outputSchema;

    private CliChatOptions(
            String model, List<ToolCallback> toolCallbacks, Map<String, Object> toolContext, String outputSchema) {
        this.model = model;
        this.toolCallbacks = List.copyOf(toolCallbacks);
        this.toolContext = Map.copyOf(toolContext);
        this.outputSchema = outputSchema;
    }

    public static Builder builder() {
        return new Builder();
    }

    @Override
    public String getModel() {
        return model;
    }

    @Override
    public List<ToolCallback> getToolCallbacks() {
        return toolCallbacks;
    }

    @Override
    public Map<String, Object> getToolContext() {
        return toolContext;
    }

    @Override
    public String getOutputSchema() {
        return outputSchema;
    }

    @Override
    public Double getFrequencyPenalty() {
        return null;
    }

    @Override
    public Integer getMaxTokens() {
        return null;
    }

    @Override
    public Double getPresencePenalty() {
        return null;
    }

    @Override
    public List<String> getStopSequences() {
        return null;
    }

    @Override
    public Double getTemperature() {
        return null;
    }

    @Override
    public Integer getTopK() {
        return null;
    }

    @Override
    public Double getTopP() {
        return null;
    }

    @Override
    public Builder mutate() {
        return new Builder()
                .model(model)
                .toolCallbacks(toolCallbacks)
                .toolContext(toolContext)
                .outputSchema(outputSchema);
    }

    @Override
    public boolean equals(Object o) {
        return o instanceof CliChatOptions other
                && Objects.equals(model, other.model)
                && toolCallbacks.equals(other.toolCallbacks)
                && toolContext.equals(other.toolContext)
                && Objects.equals(outputSchema, other.outputSchema);
    }

    @Override
    public int hashCode() {
        return Objects.hash(model, toolCallbacks, toolContext, outputSchema);
    }

    /** 同时是两个通用选项接口的 Builder：不管调用方按哪个接口 mutate()，都能链式设置 */
    public static final class Builder
            implements ToolCallingChatOptions.Builder<Builder>, StructuredOutputChatOptions.Builder<Builder> {

        private String model;
        private List<ToolCallback> toolCallbacks = new ArrayList<>();
        private Map<String, Object> toolContext = new java.util.HashMap<>();
        private String outputSchema;

        @Override
        public Builder model(String model) {
            this.model = model;
            return this;
        }

        @Override
        public Builder toolCallbacks(List<ToolCallback> toolCallbacks) {
            this.toolCallbacks = new ArrayList<>(toolCallbacks);
            return this;
        }

        @Override
        public Builder toolCallbacks(ToolCallback... toolCallbacks) {
            return toolCallbacks(List.of(toolCallbacks));
        }

        @Override
        public Builder toolContext(Map<String, Object> toolContext) {
            this.toolContext = new java.util.HashMap<>(toolContext);
            return this;
        }

        @Override
        public Builder toolContext(String key, Object value) {
            this.toolContext.put(key, value);
            return this;
        }

        @Override
        public Builder outputSchema(String outputSchema) {
            this.outputSchema = outputSchema;
            return this;
        }

        // 命令行工具不支持的采样参数：接受但忽略
        @Override
        public Builder frequencyPenalty(Double frequencyPenalty) {
            return this;
        }

        @Override
        public Builder maxTokens(Integer maxTokens) {
            return this;
        }

        @Override
        public Builder presencePenalty(Double presencePenalty) {
            return this;
        }

        @Override
        public Builder stopSequences(List<String> stopSequences) {
            return this;
        }

        @Override
        public Builder temperature(Double temperature) {
            return this;
        }

        @Override
        public Builder topK(Integer topK) {
            return this;
        }

        @Override
        public Builder topP(Double topP) {
            return this;
        }

        @Override
        public Builder clone() {
            return new Builder()
                    .model(model)
                    .toolCallbacks(toolCallbacks)
                    .toolContext(toolContext)
                    .outputSchema(outputSchema);
        }

        /** 只合并同类 Builder 的设置（其他厂商的选项含义不同，忽略） */
        @Override
        public Builder combineWith(ChatOptions.Builder<?> other) {
            if (other instanceof Builder o) {
                if (o.model != null) model = o.model;
                if (!o.toolCallbacks.isEmpty()) toolCallbacks = new ArrayList<>(o.toolCallbacks);
                toolContext.putAll(o.toolContext);
                if (o.outputSchema != null) outputSchema = o.outputSchema;
            }
            return this;
        }

        @Override
        public CliChatOptions build() {
            return new CliChatOptions(model, toolCallbacks, toolContext, outputSchema);
        }
    }
}
