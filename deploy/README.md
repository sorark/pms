# 测试服务器部署

在一台 Linux 服务器上，用 Docker 运行完整的测试环境，供测试人员通过公网访问。

```
浏览器 ──HTTPS──> web（Caddy）
                   ├─ /api/*  → api（后台镜像，与将来 AWS ECS 上的完全相同）→ db（PostgreSQL 18）
                   └─ 其他     → 前端静态文件
                  backup：每天备份数据库到 deploy/backups/
                  files-data 数据卷：上传的文件（不在数据库备份中，需要时另行备份）
```

这套结构对应将来的 AWS 架构：Caddy 相当于 CloudFront + S3，`api` 相当于 ECS，`db` 相当于 RDS。迁移到 AWS 时，后台镜像和环境变量都不需要改。

## 访问控制

- **整站访问密码**：打开网站时浏览器会先弹出用户名、密码框（Basic Auth），挡住陌生访问者和搜索引擎
- **系统登录**：进入后再用系统账号登录（admin / viewer），密码在 `.env` 中设置，**不再是默认的 admin123**
- 所有页面都带 `X-Robots-Tag: noindex`，后台管理端点（`/actuator`）和接口文档不对外开放

## 首次部署

### 1. 准备服务器

- Linux，已安装 [Docker Engine](https://docs.docker.com/engine/install/)（含 compose 插件）和 Git
- 一个域名（如 `staging.example.com`），A 记录指向服务器公网 IP
- 防火墙或安全组开放 **80** 和 **443** 端口（Caddy 申请 HTTPS 证书需要 80 端口）

### 2. 拉取代码并填写配置

```bash
git clone <仓库地址> raku && cd raku
cp deploy/.env.example deploy/.env
```

编辑 `deploy/.env`，需要生成的几个值：

```bash
# 整站访问密码的哈希，填到 BASIC_AUTH_HASH（必须用单引号括起来，因为里面有 $）
docker run --rm caddy:2-alpine caddy hash-password --plaintext '给测试人员的访问密码'

# DB_PASSWORD、APP_JWT_SECRET 各生成一个
openssl rand -base64 32
```

`APP_DEMO_ADMIN_PASSWORD` 是首次启动时创建的超级管理员 admin 的密码（只在系统中还没有任何用户时生效，之后在系统里修改）；`APP_DEMO_VIEWER_PASSWORD` 是演示账号 viewer 的密码。

### 3. 部署

```bash
./deploy/deploy.sh
```

首次部署要下载依赖、构建镜像，需要几分钟；之后有缓存，通常一分钟以内。启动后访问 `https://你的域名`，证书会自动申请。

## 发布新版本

```bash
cd raku
git pull                  # 或 git checkout <版本号/标签> 发布指定版本
./deploy/deploy.sh
```

数据库结构变更由后台启动时的 Flyway 迁移自动完成。回滚应用：`git checkout <上一个版本>` 后再执行部署脚本。注意，数据库迁移不会自动回退，涉及表结构变更时，需要先从备份恢复数据库。

## 日常运维

在 `deploy/` 目录下执行：

| 操作         | 命令                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------- |
| 查看状态     | `docker compose ps`                                                                             |
| 查看后台日志 | `docker compose logs -f api`                                                                    |
| 查看访问日志 | `docker compose logs -f web`                                                                    |
| 重启后台     | `docker compose restart api`                                                                    |
| 手动备份一次 | `docker compose exec backup sh -c 'pg_dump -Fc -f /backups/manual-$(date +%Y%m%d-%H%M%S).dump'` |
| 停止全部     | `docker compose down`（数据保留）                                                               |

### 从备份恢复数据库

```bash
docker compose stop api
docker compose exec -T db pg_restore -U raku -d raku --clean --if-exists < backups/raku-20260101-000000.dump
docker compose start api
```

### 重置测试数据

清空数据库后，后台重启时会重新写入演示数据：

```bash
docker compose down
docker volume rm raku-staging_db-data
./deploy.sh
```

## 以后改为自动部署

现在是在服务器上直接构建镜像。代码托管确定后，可以改为：CI 构建镜像并推送到镜像仓库（将来用 Amazon ECR），服务器只负责拉取镜像并重启。合并到 main 后自动部署到这台服务器。
