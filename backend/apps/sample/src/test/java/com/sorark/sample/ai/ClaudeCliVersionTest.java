package com.sorark.sample.ai;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * 开发机（mise.toml）和各系统镜像（Dockerfile）使用的 Claude Code 命令行版本必须一致：框架依赖它的参数，两处不同会让开发环境
 * 和测试服务器的 AI 行为不一样。升级时要一起改，并更新 Dockerfile 里的 SHA256，见 Dockerfile 中的说明。
 */
class ClaudeCliVersionTest {

    // 测试的工作目录是 backend/apps/sample
    private static final Path MISE = Path.of("../../../mise.toml");
    private static final List<Path> DOCKERFILES = List.of(Path.of("Dockerfile"), Path.of("../pms/Dockerfile"));

    private static String find(Path file, String regex) throws Exception {
        var m = Pattern.compile(regex, Pattern.MULTILINE).matcher(Files.readString(file));
        assertThat(m.find()).as("%s: %s", file, regex).isTrue();
        return m.group(1);
    }

    @Test
    void miseAndEveryDockerfileUseTheSameVersion() throws Exception {
        var mise = find(MISE, "^claude\\s*=\\s*\"([^\"]+)\"");
        assertThat(mise).matches("\\d+\\.\\d+\\.\\d+");
        for (var dockerfile : DOCKERFILES)
            assertThat(find(dockerfile, "^ARG CLAUDE_CODE_VERSION=(\\S+)"))
                    .as("%s", dockerfile)
                    .isEqualTo(mise);
    }

    @Test
    void dockerfileChecksumsAreSha256AndTheSameEverywhere() throws Exception {
        var x64 = find(DOCKERFILES.getFirst(), "^ARG CLAUDE_SHA256_X64=(\\S+)");
        var arm64 = find(DOCKERFILES.getFirst(), "^ARG CLAUDE_SHA256_ARM64=(\\S+)");
        assertThat(x64).matches("[a-f0-9]{64}");
        assertThat(arm64).matches("[a-f0-9]{64}");
        for (var dockerfile : DOCKERFILES) {
            assertThat(find(dockerfile, "^ARG CLAUDE_SHA256_X64=(\\S+)"))
                    .as("%s", dockerfile)
                    .isEqualTo(x64);
            assertThat(find(dockerfile, "^ARG CLAUDE_SHA256_ARM64=(\\S+)"))
                    .as("%s", dockerfile)
                    .isEqualTo(arm64);
        }
    }
}
