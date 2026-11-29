#!/usr/bin/env bash
# 构建并（重新）启动测试环境。在服务器上执行：./deploy/deploy.sh
# 发布新版本：先 git pull（或 git checkout 指定版本），再执行本脚本
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "缺少 deploy/.env：请先执行 cp deploy/.env.example deploy/.env 并填写" >&2
  exit 1
fi

echo "==> 版本：$(git -C .. log -1 --format='%h %s')"
echo "==> 构建镜像并启动（数据库迁移由后台启动时自动执行）"
docker compose up -d --build --remove-orphans --wait

echo "==> 清理旧镜像"
docker image prune -f >/dev/null

docker compose ps
echo "==> 部署完成"
