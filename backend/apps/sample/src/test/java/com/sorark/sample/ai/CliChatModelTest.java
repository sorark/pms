package com.sorark.sample.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sorark.raku.ai.RakuAiProperties;
import com.sorark.raku.ai.cli.CliChatModel;
import com.sorark.raku.ai.cli.CliChatOptions;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.content.Media;
import org.springframework.util.MimeType;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * 命令行方式的模型（{@link CliChatModel}）：用假的命令行（{@link FakeCli}）验证命令行参数、提示的传递、附件、
 * 结果与用量的读取、失败与超时的处理。不依赖 Spring 和数据库。
 */
class CliChatModelTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private static CliChatModel model(Duration timeout, int concurrency, String... extraArgs) {
        var config = new RakuAiProperties.Cli(true, FakeCli.command(), timeout, concurrency, List.of(extraArgs), null);
        return new CliChatModel(config, JSON, null);
    }

    private static CliChatModel model() {
        return model(Duration.ofSeconds(30), 2);
    }

    private static JsonNode echo(CliChatModel model, Prompt prompt) throws Exception {
        return JSON.readTree(model.call(prompt).getResult().getOutput().getText());
    }

    private static List<String> args(JsonNode echo) {
        return echo.path("args").valueStream().map(JsonNode::asString).toList();
    }

    @Test
    void singleTurnPassesPromptOnStdinAndSystemPromptByFile() throws Exception {
        var options = CliChatOptions.builder().model("haiku").build();
        var result = echo(
                model(),
                new Prompt(
                        List.of(new SystemMessage("SYS-1"), new SystemMessage("SYS-2"), new UserMessage("@echo hello")),
                        options));

        // 用户的文字只走标准输入；系统提示（多条合并）走临时目录里的文件，不出现在参数中
        assertThat(result.path("stdin").asString()).isEqualTo("@echo hello");
        assertThat(result.path("system").asString()).isEqualTo("SYS-1\n\nSYS-2");
        var args = args(result);
        assertThat(args).doesNotContain("SYS-1", "@echo hello");
        assertThat(args).containsSubsequence("-p", "--output-format", "json");
        assertThat(args).containsSequence("--model", "haiku");
        assertThat(args).containsSequence("--system-prompt-file", "system.txt");
        // 隔离：不加载设置、不留会话、不能确认的操作直接拒绝、内置工具全部关闭
        assertThat(args).contains("--no-session-persistence", "--disable-slash-commands");
        assertThat(args).containsSequence("--setting-sources", "");
        assertThat(args).containsSequence("--permission-mode", "dontAsk");
        assertThat(args).containsSequence("--tools", "");
        assertThat(args).doesNotContain("--allowedTools", "--mcp-config", "--json-schema");
    }

    @Test
    void usesDefaultModelWhenNoneIsGiven() throws Exception {
        var result = echo(model(), new Prompt(List.of(new UserMessage("@echo"))));
        assertThat(args(result)).doesNotContain("--model");
    }

    @Test
    void structuredOutputSchemaAndExtraArgs() throws Exception {
        var schema = "{\"type\":\"object\"}";
        var options = CliChatOptions.builder().outputSchema(schema).build();
        var result = echo(
                model(Duration.ofSeconds(30), 2, "--effort", "low"),
                new Prompt(List.of(new UserMessage("@echo")), options));
        var args = args(result);
        assertThat(args).containsSequence("--json-schema", schema);
        // 额外参数在框架固定的参数之后
        assertThat(args.subList(args.size() - 2, args.size())).containsExactly("--effort", "low");
    }

    @Test
    void conversationHistoryBecomesATranscript() throws Exception {
        var result = echo(
                model(),
                new Prompt(List.of(
                        new UserMessage("first question"),
                        new AssistantMessage("first answer"),
                        new UserMessage("@echo second"))));
        assertThat(result.path("stdin").asString()).isEqualTo("""
                        Conversation so far. Reply to the last <user> message.
                        <user>
                        first question
                        </user>
                        <assistant>
                        first answer
                        </assistant>
                        <user>
                        @echo second
                        </user>
                        """);
    }

    @Test
    void attachmentsAreSavedInTheWorkDirAndOnlyThoseCanBeRead() throws Exception {
        var png = Media.builder()
                .mimeType(MimeType.valueOf("image/png"))
                .data(new byte[] {1, 2, 3})
                .build();
        var pdf = Media.builder()
                .mimeType(MimeType.valueOf("application/pdf"))
                .data(new byte[] {4})
                .build();
        var user = UserMessage.builder()
                .text("@echo read these")
                .media(List.of(png, pdf))
                .build();
        var result = echo(model(), new Prompt(List.of(user)));

        assertThat(result.path("files").valueStream().map(JsonNode::asString))
                .contains("attachment-1.png", "attachment-2.pdf");
        assertThat(result.path("stdin").asString())
                .endsWith("Attached files (read them with the Read tool): attachment-1.png, attachment-2.pdf");
        var args = args(result);
        assertThat(args).containsSequence("--tools", "Read");
        // Read 只允许读本目录的附件（不能读到服务器上的其他文件）
        assertThat(args).containsSequence("--allowedTools", "Read(./attachment-*)");
    }

    @Test
    void workDirIsRemovedAfterTheCall() throws Exception {
        var result = echo(model(), new Prompt(List.of(new UserMessage("@echo"))));
        assertThat(Files.exists(Path.of(result.path("cwd").asString()))).isFalse();
    }

    @Test
    void readsTextAndUsage() {
        var response = model().call(new Prompt(List.of(new UserMessage("hi"))));
        assertThat(response.getResult().getOutput().getText()).isEqualTo("ok");
        var usage = response.getMetadata().getUsage();
        // 输入 = 新输入 + 缓存读取 + 缓存写入
        assertThat(usage.getPromptTokens()).isEqualTo(10 + 100 + 1000);
        assertThat(usage.getCompletionTokens()).isEqualTo(5);
        assertThat(response.getMetadata().getModel()).isEqualTo("fake-model");
    }

    @Test
    void failuresBecomeCliExceptions() {
        var model = model();
        assertThatThrownBy(() -> model.call(new Prompt(List.of(new UserMessage("@fail")))))
                .isInstanceOf(CliChatModel.CliException.class)
                .hasMessageContaining("exited with 3");
        assertThatThrownBy(() -> model.call(new Prompt(List.of(new UserMessage("@error")))))
                .isInstanceOf(CliChatModel.CliException.class)
                .hasMessageContaining("boom");
        assertThatThrownBy(() -> model.call(new Prompt(List.of(new UserMessage("@notjson")))))
                .isInstanceOf(CliChatModel.CliException.class)
                .hasMessageContaining("did not return JSON");
    }

    @Test
    void commandThatCannotStart() {
        var config = new RakuAiProperties.Cli(
                true, List.of("raku-no-such-command"), Duration.ofSeconds(5), 1, List.of(), null);
        assertThatThrownBy(() -> new CliChatModel(config, JSON, null).call(new Prompt(List.of(new UserMessage("hi")))))
                .isInstanceOf(CliChatModel.CliException.class)
                .hasMessageContaining("Cannot start");
    }

    @Test
    void timeoutKillsTheProcess() {
        var model = model(Duration.ofSeconds(2), 1);
        var started = System.nanoTime();
        assertThatThrownBy(() -> model.call(new Prompt(List.of(new UserMessage("@sleep")))))
                .isInstanceOf(CliChatModel.CliException.class)
                .hasMessageContaining("timed out");
        // 不等到假命令自己结束（60 秒）
        assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(20));
    }

    @Test
    void lastMessageMustBeFromTheUser() {
        assertThatThrownBy(() -> model().call(new Prompt(List.of(new UserMessage("q"), new AssistantMessage("a")))))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void toolsNeedASignedInUserAndARunningServer() {
        var tool = new org.springframework.ai.tool.ToolCallback() {
            @Override
            public org.springframework.ai.tool.definition.ToolDefinition getToolDefinition() {
                return org.springframework.ai.tool.definition.ToolDefinition.builder()
                        .name("t")
                        .description("d")
                        .inputSchema("{}")
                        .build();
            }

            @Override
            public String call(String input) {
                return "x";
            }
        };
        var options = CliChatOptions.builder().toolCallbacks(tool).build();
        // 没有登录用户（测试线程没有 SecurityContext）时不开放工具
        var config = new RakuAiProperties.Cli(true, FakeCli.command(), Duration.ofSeconds(5), 1, List.of(), null);
        var bridge = new com.sorark.raku.ai.cli.CliToolBridge(config, null, JSON);
        assertThatThrownBy(() -> new CliChatModel(config, JSON, bridge)
                        .call(new Prompt(List.of(new UserMessage("hi")), options)))
                .isInstanceOf(IllegalStateException.class);
    }
}
