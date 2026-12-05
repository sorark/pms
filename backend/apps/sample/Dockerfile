# syntax=docker/dockerfile:1
# 示例系统后台镜像。构建上下文是 backend/（需要连同框架模块一起构建）：
#   docker build -f backend/apps/sample/Dockerfile -t raku-sample-api backend
# 运行需要的环境变量见 src/main/resources/application-prod.yaml
# 新建业务系统时复制本文件，替换 APP 即可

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
COPY apps/${APP}/pom.xml apps/${APP}/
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
    JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"

EXPOSE 8080
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
