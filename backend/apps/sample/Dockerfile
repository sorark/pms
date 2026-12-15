# syntax=docker/dockerfile:1
# 示例系统后台镜像。构建上下文是 backend/（需要连同框架模块一起构建）：
#   docker build -f backend/apps/sample/Dockerfile -t raku-sample-api backend
# 运行需要的环境变量见 src/main/resources/application-prod.yaml
# 新建业务系统时复制本文件，替换 APP 即可
#
# AI 命令行方式（raku.ai.cli）需要镜像里有 Claude Code 命令行（原生二进制，镜像增大约 450MB，所以默认不安装）：
#   docker build --build-arg INSTALL_CLAUDE_CLI=true -f backend/apps/sample/Dockerfile -t raku-sample-api backend
# deploy/compose.yaml 由 deploy/.env 的 AI_CLI=true 打开。
ARG INSTALL_CLAUDE_CLI=false

# ---------- 各业务系统的 pom.xml ----------
# 根 pom 的 <modules> 列出了所有业务系统，Maven 需要它们的 pom 都存在（即使只构建其中一个）。
# 只留下 pom.xml：源码变更不会让下面「下载依赖」的缓存层失效，新增业务系统时也不用改这里
FROM alpine:3 AS poms
COPY apps /apps
RUN find /apps -type f ! -name pom.xml -delete

# ---------- 构建 ----------
FROM eclipse-temurin:25-jdk-alpine AS build
ARG APP=sample
WORKDIR /workspace

# 先只复制各模块的 pom 并下载依赖：代码变更时可复用这一层缓存
COPY .mvn .mvn
COPY mvnw pom.xml ./
COPY framework/raku-core/pom.xml framework/raku-core/
COPY framework/raku-security/pom.xml framework/raku-security/
COPY framework/raku-system/pom.xml framework/raku-system/
COPY framework/raku-ai/pom.xml framework/raku-ai/
COPY --from=poms /apps apps
# Maven 本体的下载偶尔被 Maven Central 限流（429），失败时等一会儿重试
RUN --mount=type=cache,target=/root/.m2 for i in 1 2 3 4 5; do ./mvnw -B -v >/dev/null && break; \
      [ $i = 5 ] && exit 1; sleep $((i * 10)); done
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q -pl apps/${APP} -am dependency:go-offline

COPY framework framework
COPY apps/${APP}/src apps/${APP}/src
# 测试在 CI 中单独运行（需要 Docker），这里只打包
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q -pl apps/${APP} -am -DskipTests package \
    && java -Djarmode=tools -jar apps/${APP}/target/*.jar extract --layers --launcher --destination extracted

# ---------- AI 命令行（可选）----------
# 固定版本并校验 SHA256（不用 curl | bash 的安装脚本）。升级时一起改：
#   1. 下面的 CLAUDE_CODE_VERSION 和两个 SHA256（取自 https://downloads.claude.ai/claude-code-releases/<版本>/manifest.json
#      中 platforms 的 linux-x64-musl / linux-arm64-musl 的 checksum）
#   2. 仓库根目录 mise.toml 的 claude 版本（开发机用的版本），以及另一个系统的 Dockerfile（ClaudeCliVersionTest 检查都一致）
# 升级前先在开发环境跑 AI 的测试：框架依赖它的参数（--setting-sources、--json-schema、--mcp-config 等）
FROM alpine:3 AS claude-cli-false
RUN mkdir /out

FROM alpine:3 AS claude-cli-true
ARG CLAUDE_CODE_VERSION=2.1.339
ARG CLAUDE_SHA256_X64=cb215c78b420da5ad98c71d4eea8426679e302eca0f6026b594c1318710f0e4b
ARG CLAUDE_SHA256_ARM64=5069a1f652718131a3b1ce7229f7a87b56b77e20223602e0d05c0f9115715f0f
ARG TARGETARCH
RUN apk add --no-cache curl \
    && case "$TARGETARCH" in \
        amd64) platform=linux-x64-musl; sum=$CLAUDE_SHA256_X64 ;; \
        arm64) platform=linux-arm64-musl; sum=$CLAUDE_SHA256_ARM64 ;; \
        *) echo "unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
       esac \
    && mkdir /out \
    && curl -fsSL -o /out/claude "https://downloads.claude.ai/claude-code-releases/${CLAUDE_CODE_VERSION}/${platform}/claude" \
    && echo "${sum}  /out/claude" | sha256sum -c - \
    && chmod 755 /out/claude

# INSTALL_CLAUDE_CLI 为 true 时是上面下载的命令行，否则是空目录（BuildKit 不会构建用不到的阶段）
FROM claude-cli-${INSTALL_CLAUDE_CLI} AS claude-cli

# ---------- 运行 ----------
FROM eclipse-temurin:25-jre-alpine
WORKDIR /app

# 上传文件的本地存储目录（raku.system.file.local-dir 默认 ./data/files）；测试服务器挂载为数据卷，AWS 上改用 S3
RUN addgroup -S app && adduser -S app -G app \
    && mkdir -p /app/data/files && chown -R app:app /app/data
USER app

# 按变更频率分层：依赖很少变，应用代码常变，推送镜像时通常只需上传最后一层
COPY --from=build /workspace/extracted/dependencies/ ./
COPY --from=build /workspace/extracted/spring-boot-loader/ ./
COPY --from=build /workspace/extracted/snapshot-dependencies/ ./
COPY --from=build /workspace/extracted/application/ ./
# AI 命令行（没有安装时 /out 是空的，什么也不复制）。放在 /usr/local/bin，在 PATH 中，raku.ai.cli.command 默认的 claude 即可
COPY --from=claude-cli /out/ /usr/local/bin/

# DISABLE_AUTOUPDATER / CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC：命令行不自动更新（版本固定），不发送非必要的网络请求
ENV SPRING_PROFILES_ACTIVE=prod \
    DISABLE_AUTOUPDATER=1 \
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
    JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"

EXPOSE 8080
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
