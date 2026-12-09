package com.sorark.raku.ai.cli;

import com.sorark.raku.ai.RakuAiProperties;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.MessageType;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.metadata.ChatResponseMetadata;
import org.springframework.ai.chat.metadata.DefaultUsage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.content.Media;
import org.springframework.ai.model.tool.StructuredOutputChatOptions;
import org.springframework.ai.model.tool.ToolCallingChatOptions;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.security.core.context.SecurityContextHolder;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 通过命令行工具（Claude Code 的 {@code claude -p}）回答的 {@link ChatModel}，代替 API Key 方式的模型。
 *
 * <p>每次调用启动一个进程：提示通过标准输入传入，结果取标准输出的 JSON。命令行只当作「模型」使用，不让它碰本机：
 *
 * <ul>
 *   <li>工作目录是每次新建、结束即删除的临时目录；不加载任何设置、会话、技能（{@code --setting-sources ""} 等）
 *   <li>内置工具全部关闭；有附件（图片、PDF）时只开放对临时目录内附件的 {@code Read}
 *   <li>提示中的系统消息替换命令行默认的系统提示；用户的文字只走标准输入，不拼进命令行参数
 *   <li>提示中有工具（{@link ToolCallback}）时，通过 {@link CliToolBridge} 以 MCP 暴露，命令行回调本系统执行
 * </ul>
 *
 * <p>多轮对话没有原生支持：对话历史排成 {@code <user>} / {@code <assistant>} 的记录放进标准输入。
 */
public class CliChatModel implements ChatModel {

    private static final Logger log = LoggerFactory.getLogger(CliChatModel.class);
    /** 标准输出的上限（回答是文字，远小于此；防止异常输出占满内存） */
    private static final int MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

    private final RakuAiProperties.Cli config;
    private final JsonMapper json;
    private final CliToolBridge bridge;
    private final Semaphore slots;

    public CliChatModel(RakuAiProperties.Cli config, JsonMapper json, CliToolBridge bridge) {
        this.config = config;
        this.json = json;
        this.bridge = bridge;
        this.slots = new Semaphore(Math.max(1, config.maxConcurrency()), true);
    }

    @Override
    public ChatOptions getDefaultOptions() {
        return CliChatOptions.builder().build();
    }

    @Override
    public ChatResponse call(Prompt prompt) {
        var options = prompt.getOptions();
        // 模型：按功能指定的（chat / report / form-fill）优先，其次是 raku.ai.cli.model，都没有时用命令行自己的默认模型
        var model = options == null ? null : options.getModel();
        if (model == null || model.isBlank()) model = config.model();
        var schema = options instanceof StructuredOutputChatOptions s ? s.getOutputSchema() : null;
        List<ToolCallback> tools = options instanceof ToolCallingChatOptions t ? t.getToolCallbacks() : List.of();
        var input = Input.of(prompt.getInstructions());

        boolean acquired;
        try {
            acquired = slots.tryAcquire(config.timeout().toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new CliException("Interrupted while waiting for the CLI", e);
        }
        if (!acquired) throw new CliException("Too many AI CLI processes are running", null);
        try {
            return run(model, schema, tools, input);
        } finally {
            slots.release();
        }
    }

    /** 命令行调用失败（启动不了、超时、退出码非 0、返回错误等）。调用方按一般的运行时异常处理 */
    public static class CliException extends RuntimeException {
        public CliException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    // ---------- 提示 ----------

    /** 系统提示、标准输入文字、附件 */
    record Input(String system, String stdin, List<Media> media) {

        static Input of(List<Message> messages) {
            var system = new StringBuilder();
            var turns = new ArrayList<Message>();
            var media = new ArrayList<Media>();
            for (var m : messages) {
                var type = m.getMessageType();
                if (type == MessageType.SYSTEM) {
                    if (!system.isEmpty()) system.append("\n\n");
                    system.append(m.getText());
                } else if (type == MessageType.USER || type == MessageType.ASSISTANT) {
                    turns.add(m);
                    if (m instanceof UserMessage u) media.addAll(u.getMedia());
                } else {
                    throw new IllegalArgumentException("Unsupported message type: " + type);
                }
            }
            if (turns.isEmpty() || turns.getLast().getMessageType() != MessageType.USER)
                throw new IllegalArgumentException("The last message must be a user message");

            var stdin = new StringBuilder();
            if (turns.size() == 1) {
                stdin.append(turns.getFirst().getText());
            } else {
                stdin.append("Conversation so far. Reply to the last <user> message.\n");
                for (var m : turns) {
                    var tag = m instanceof AssistantMessage ? "assistant" : "user";
                    stdin.append('<')
                            .append(tag)
                            .append(">\n")
                            .append(m.getText())
                            .append("\n</")
                            .append(tag)
                            .append(">\n");
                }
            }
            if (!media.isEmpty()) {
                stdin.append("\n\nAttached files (read them with the Read tool): ");
                var names = new ArrayList<String>();
                for (int i = 0; i < media.size(); i++) names.add(attachmentName(i, media.get(i)));
                stdin.append(String.join(", ", names));
            }
            return new Input(system.toString(), stdin.toString(), List.copyOf(media));
        }
    }

    static String attachmentName(int index, Media media) {
        var subtype = media.getMimeType().getSubtype();
        var ext = switch (subtype) {
            case "jpeg" -> "jpg";
            case "png", "gif", "webp", "pdf" -> subtype;
            default -> throw new IllegalArgumentException("Unsupported attachment type: " + media.getMimeType());
        };
        return "attachment-" + (index + 1) + "." + ext;
    }

    // ---------- 执行 ----------

    private ChatResponse run(String model, String schema, List<ToolCallback> tools, Input input) {
        Path dir = null;
        CliToolBridge.Session session = null;
        try {
            // 临时目录（POSIX 上只有本用户可访问）：附件、系统提示、MCP 配置（含令牌）都放这里，结束即删除
            dir = Files.createTempDirectory("raku-ai-cli-");
            write(dir.resolve("system.txt"), input.system());
            var media = input.media();
            for (int i = 0; i < media.size(); i++) {
                if (!(media.get(i).getData() instanceof byte[] bytes))
                    throw new IllegalArgumentException("Attachment data must be bytes");
                Files.write(dir.resolve(attachmentName(i, media.get(i))), bytes);
            }
            if (!tools.isEmpty()) {
                session = bridge.open(tools, SecurityContextHolder.getContext().getAuthentication());
                write(dir.resolve("mcp.json"), session.mcpConfig());
            }
            var command = command(model, schema, !media.isEmpty(), !tools.isEmpty());
            var output = execute(command, dir, input.stdin());
            return response(output, model);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        } finally {
            if (session != null) session.close();
            if (dir != null) delete(dir);
        }
    }

    /** 命令行参数（用户的内容不在其中：系统提示、MCP 配置通过临时目录的文件，正文走标准输入） */
    List<String> command(String model, String schema, boolean attachments, boolean tools) {
        var cmd = new ArrayList<>(config.command());
        cmd.addAll(List.of("-p", "--output-format", "json", "--no-session-persistence"));
        // 不加载用户 / 项目的设置、技能（不受这台机器上其他用途的配置影响）；没有人可以确认，不允许的操作直接拒绝
        cmd.addAll(List.of("--setting-sources", "", "--disable-slash-commands", "--permission-mode", "dontAsk"));
        cmd.addAll(List.of("--system-prompt-file", "system.txt"));
        if (model != null && !model.isBlank()) {
            // 不能以 - 开头：否则会被当作命令行的选项
            if (model.strip().startsWith("-")) throw new IllegalArgumentException("Invalid AI model name: " + model);
            cmd.addAll(List.of("--model", model.strip()));
        }
        if (schema != null && !schema.isBlank()) cmd.addAll(List.of("--json-schema", schema));
        var allowed = new ArrayList<String>();
        if (attachments) allowed.add("Read(./attachment-*)");
        if (tools) allowed.add("mcp__" + CliToolBridge.SERVER_NAME);
        // 内置工具：没有附件时全部关闭；有附件时只开 Read（且只允许读本目录的附件）
        cmd.addAll(List.of("--tools", attachments ? "Read" : ""));
        if (!allowed.isEmpty()) {
            cmd.add("--allowedTools");
            cmd.addAll(allowed);
        }
        if (tools) cmd.addAll(List.of("--strict-mcp-config", "--mcp-config", "mcp.json"));
        cmd.addAll(config.extraArgs());
        return cmd;
    }

    private String execute(List<String> command, Path dir, String stdin) throws IOException {
        var builder = new ProcessBuilder(command).directory(dir.toFile());
        applyEnvironment(builder.environment(), config, dir.resolve(".claude-config"));
        builder.redirectError(dir.resolve("stderr.txt").toFile());
        Process process;
        try {
            process = builder.start();
        } catch (IOException e) {
            throw new CliException(
                    "Cannot start the AI CLI (" + config.command().getFirst() + ")", e);
        }
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            var stdout = CompletableFuture.supplyAsync(
                    () -> {
                        try (var in = process.getInputStream()) {
                            return in.readNBytes(MAX_OUTPUT_BYTES);
                        } catch (IOException e) {
                            throw new UncheckedIOException(e);
                        }
                    },
                    executor);
            try (var out = process.getOutputStream()) {
                out.write(stdin.getBytes(StandardCharsets.UTF_8));
            } catch (IOException e) {
                // 进程已经退出时写入会失败：以退出结果为准
                log.debug("Cannot write the prompt to the AI CLI", e);
            }
            boolean finished = process.waitFor(config.timeout().toMillis(), TimeUnit.MILLISECONDS);
            if (!finished) {
                kill(process);
                throw new CliException("The AI CLI timed out after " + config.timeout(), null);
            }
            var text = new String(stdout.get(10, TimeUnit.SECONDS), StandardCharsets.UTF_8);
            if (process.exitValue() != 0) {
                // 失败的原因（未登录、令牌无效等）在 JSON 的 result 里；取不出时用原文
                var reason = failureReason(text, stderr(dir));
                log.warn("AI CLI exited with {}: {}", process.exitValue(), reason);
                throw new CliException("The AI CLI exited with " + process.exitValue() + ": " + reason, null);
            }
            return text;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            kill(process);
            throw new CliException("Interrupted while waiting for the AI CLI", e);
        } catch (java.util.concurrent.ExecutionException | java.util.concurrent.TimeoutException e) {
            kill(process);
            throw new CliException("Cannot read the AI CLI output", e);
        }
    }

    /** 配置了令牌时去掉这些环境变量：它们是其他的认证方式（API Key、云厂商），不能让它们盖过订阅令牌 */
    private static final List<String> OTHER_AUTH = List.of(
            "ANTHROPIC_API_KEY",
            "ANTHROPIC_AUTH_TOKEN",
            "CLAUDE_CODE_USE_BEDROCK",
            "CLAUDE_CODE_USE_VERTEX",
            "CLAUDE_CODE_USE_FOUNDRY");

    /**
     * 命令行进程的环境变量。配置了 {@code oauth-token} 时：只用它认证——传入令牌，配置目录换成本次调用的空目录
     * （不读也不写这台机器上的登录信息），并去掉其他认证方式；没有配置时原样继承后台进程的环境。
     */
    public static void applyEnvironment(Map<String, String> env, RakuAiProperties.Cli config, Path configDir) {
        var token = config.oauthToken();
        if (token == null || token.isBlank()) return;
        OTHER_AUTH.forEach(env::remove);
        env.put("CLAUDE_CODE_OAUTH_TOKEN", token.strip());
        env.put("CLAUDE_CONFIG_DIR", configDir.toString());
    }

    private static void kill(Process process) {
        // 命令行可能再启动子进程（MCP 等）：一并结束
        process.descendants().forEach(ProcessHandle::destroyForcibly);
        process.destroyForcibly();
    }

    private ChatResponse response(String output, String requestedModel) {
        JsonNode root;
        try {
            root = json.readTree(output);
        } catch (JacksonException e) {
            throw new CliException("The AI CLI did not return JSON: " + abbreviate(output), e);
        }
        var result = root.path("result");
        if (root.path("is_error").asBoolean(false) || !result.isString())
            throw new CliException(
                    "The AI CLI reported an error (" + root.path("subtype").asString("?") + "): "
                            + abbreviate(result.asString("")),
                    null);

        var usage = root.path("usage");
        // 与 API 方式相同的口径：输入 = 没有命中缓存的输入，缓存读取、缓存写入单独统计（价格不同，要分开看）
        int input = usage.path("input_tokens").asInt(0);
        int outputTokens = usage.path("output_tokens").asInt(0);
        long cacheRead = usage.path("cache_read_input_tokens").asLong(0);
        long cacheWrite = usage.path("cache_creation_input_tokens").asLong(0);
        var metadata = ChatResponseMetadata.builder()
                .model(mainModel(root.path("modelUsage"), requestedModel))
                .usage(new DefaultUsage(input, outputTokens, input + outputTokens, Map.of(), cacheRead, cacheWrite))
                .keyValue("costUsd", root.path("total_cost_usd").asDouble(0))
                .keyValue("numTurns", root.path("num_turns").asInt(0))
                .build();
        return new ChatResponse(List.of(new Generation(new AssistantMessage(result.asString()))), metadata);
    }

    /**
     * 本次回答的主要模型：命令行返回的 modelUsage 按模型列出用量（命令行内部的辅助步骤可能用到别的、更小的模型），
     * 取用量（含缓存）最多的那个；没有时用请求指定的模型
     */
    static String mainModel(JsonNode modelUsage, String requested) {
        String best = null;
        long bestTokens = -1;
        for (var name : modelUsage.propertyNames()) {
            var u = modelUsage.path(name);
            long tokens = u.path("inputTokens").asLong(0)
                    + u.path("outputTokens").asLong(0)
                    + u.path("cacheReadInputTokens").asLong(0)
                    + u.path("cacheCreationInputTokens").asLong(0);
            if (tokens > bestTokens) {
                best = name;
                bestTokens = tokens;
            }
        }
        return best != null ? best : requested;
    }

    // ---------- 工具 ----------

    private static void write(Path file, String text) throws IOException {
        Files.writeString(file, text, StandardCharsets.UTF_8);
    }

    /** 命令行失败的原因：标准输出的 JSON 中的 result（认证失败等都在这里），否则是标准错误 / 原文 */
    private String failureReason(String output, String stderr) {
        try {
            var result = json.readTree(output).path("result");
            if (result.isString() && !result.asString().isBlank()) return abbreviate(result.asString());
        } catch (JacksonException e) {
            // 不是 JSON：用下面的原文
        }
        return stderr.isBlank() ? abbreviate(output) : stderr;
    }

    private static String stderr(Path dir) {
        try {
            return abbreviate(Files.readString(dir.resolve("stderr.txt"), StandardCharsets.UTF_8));
        } catch (IOException e) {
            return "";
        }
    }

    private static String abbreviate(String text) {
        var t = text.strip();
        return t.length() <= 500 ? t : t.substring(0, 500) + "...";
    }

    private static void delete(Path dir) {
        try (Stream<Path> files = Files.walk(dir)) {
            files.sorted(Comparator.reverseOrder()).forEach(p -> p.toFile().delete());
        } catch (IOException e) {
            log.debug("Cannot delete {}", dir, e);
        }
    }
}
