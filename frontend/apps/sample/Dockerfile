# syntax=docker/dockerfile:1
# 示例系统前端静态文件镜像（Caddy）。构建上下文是 frontend/（需要连同框架一起构建）：
#   docker build -f frontend/apps/sample/Dockerfile -t raku-sample-web frontend
# 用于自建服务器部署；上线 AWS 后前端改放 S3 + CloudFront。站点配置由部署方挂载 Caddyfile（见 deploy/Caddyfile）
# 新建业务系统时复制本文件，替换 APP 即可

# ---------- 构建 ----------
FROM node:26-alpine AS build
ARG APP=sample
WORKDIR /workspace
RUN npm install -g pnpm@12.23.0

# 先只复制依赖清单：依赖不变时复用缓存
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/framework/package.json packages/framework/
COPY apps/${APP}/package.json apps/${APP}/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter "raku-${APP}..."

COPY tsconfig.base.json vite.shared.ts ./
COPY packages/framework packages/framework
COPY apps/${APP} apps/${APP}
# 生产构建：关闭 mock，接口走同域名的 /api
RUN pnpm --filter "raku-${APP}" build

# ---------- 运行 ----------
FROM caddy:2-alpine
ARG APP=sample
COPY --from=build /workspace/apps/${APP}/dist /srv
