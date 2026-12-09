# syntax=docker/dockerfile:1
# PMS 后台镜像。构建上下文是 backend/（需要连同框架模块一起构建）：
#   docker build -f backend/apps/pms/Dockerfile -t raku-pms-api backend
# 运行需要的环境变量见 src/main/resources/application-prod.yaml

# ---------- 各业务系统的 pom.xml ----------
# 根 pom 的 <modules> 列出了所有业务系统，Maven 需要它们的 pom 都存在（即使只构建其中一个）。
# 只留下 pom.xml：源码变更不会让下面「下载依赖」的缓存层失效，新增业务系统时也不用改这里
FROM alpine:3 AS poms
COPY apps /apps
RUN find /apps -type f ! -name pom.xml -delete

# ---------- 构建 ----------
FROM eclipse-temurin:25-jdk-alpine AS build
ARG APP=pms
WORKDIR /workspace

# 先只复制各模块的 pom 并下载依赖：代码变更时可复用这一层缓存
COPY .mvn .mvn
COPY mvnw pom.xml ./
COPY framework/raku-core/pom.xml framework/raku-core/
COPY framework/raku-security/pom.xml framework/raku-security/
COPY framework/raku-system/pom.xml framework/raku-system/
COPY framework/raku-ai/pom.xml framework/raku-ai/
COPY --from=poms /apps apps
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q -pl apps/${APP} -am dependency:go-offline

COPY framework framework
COPY apps/${APP}/src apps/${APP}/src
# 测试在 CI 中单独运行（需要 Docker），这里只打包
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q -pl apps/${APP} -am -DskipTests package \
    && java -Djarmode=tools -jar apps/${APP}/target/*.jar extract --layers --launcher --destination extracted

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

ENV SPRING_PROFILES_ACTIVE=prod \
    SERVER_PORT=8080 \
    JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"

EXPOSE 8080
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
