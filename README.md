# Raku

中后台系统的开发框架（基盘），以及基于它开发的各个业务系统，放在同一个仓库。
前端 React + TypeScript，后台 Spring Boot + PostgreSQL。

```
raku/
├─ frontend/                    pnpm 工作区，详见 frontend/README.md
│  ├─ packages/framework/       ← 前端框架 @sorark/raku（控件、布局、请求、登录态、多语言）
│  ├─ apps/sample/              ← 示例系统（演示框架用法 + 框架回归测试）
│  └─ apps/pms/                 ← PMS：项目、人员、费用、预算管理（开发中）
├─ backend/                     Maven 多模块
│  ├─ framework/raku-core/      ← 后台框架：统一错误、分页、多语言、OpenAPI
│  ├─ framework/raku-security/  ← 后台框架：JWT 鉴权、权限、401/403
│  ├─ framework/raku-system/    ← 后台框架：登录、用户、角色、操作日志、文件、任务、通知、承认
│  ├─ framework/raku-ai/        ← 后台框架：AI 功能（Spring AI，可选）
│  ├─ apps/sample/              ← 示例系统
│  └─ apps/pms/                 ← PMS（数据库见 apps/pms/compose.yaml）
├─ deploy/                      测试服务器部署（Caddy + 后台 + PostgreSQL + 备份）
├─ compose.yaml                 本地 PostgreSQL
├─ mise.toml                    工具版本（Java / Node / pnpm / lefthook / cog / gh）+ 统一命令
└─ lefthook.yml                 Git 提交钩子
```

**一个业务系统 = `frontend/apps/<名称>` + `backend/apps/<名称>`**，各自独立构建、部署。框架代码只在 `framework/` 中，所有业务系统共用；框架改动会立即作用于所有系统，由各系统的测试保证不被破坏。

## 框架与业务系统的边界

- **依赖方向只能是「业务系统 → 框架」**：框架不能引用任何业务系统，业务系统之间也不能互相引用。前端由 ESLint 规则检查，后台由 Maven 模块依赖保证。
- **业务系统只通过公开入口使用框架**：前端是 `@sorark/raku/ui/*`、`/pro`、`/layout`、`/core`、`/i18n`、`/pages`、`/system`、`/mocks`、`/testing`、`/styles.css`；后台引入 `raku-core`、`raku-security`、`raku-system`（需要 AI 功能时再加 `raku-ai`）依赖即自动生效（Spring Boot 自动配置）。
- **业务系统不复制、不修改框架代码**：需要定制时，用框架提供的扩展方式——主题 token、组件属性/插槽、配置项（如 `raku.security.*`）、覆盖 Bean。确实需要改框架时，在 `framework/` 中修改，并保证所有业务系统的测试通过。
- **业务专属组件**放在各自的 `apps/<名称>/src/components/`；若第二个系统也需要，再移入框架。

## 环境准备

所有平台都只需要三样东西：**Git 2.31+**、**[mise](https://mise.jdx.dev/getting-started.html)**、**能运行容器的 Docker 环境**。Java、Node、pnpm 等由 mise 统一安装，Maven 由 `backend/` 自带的 Maven Wrapper 提供。

| 平台            | Docker 环境                                                              |
| --------------- | ------------------------------------------------------------------------ |
| macOS           | OrbStack（推荐，轻快）；也可用 Docker Desktop、Rancher Desktop 或 Colima |
| Windows（WSL2） | 在 WSL 内安装 Docker Engine，**不需要 Docker Desktop**（见下方）         |
| Linux           | Docker Engine                                                            |

装好后，在仓库根目录执行：

```bash
mise install      # 按 mise.toml 安装 Java 25、Node 26、pnpm 12、lefthook、cog、gh
mise run setup    # 安装前端依赖，启用 Git 提交钩子
```

### Windows：在 WSL2 中开发

整个项目都在 WSL 的 Linux 环境里运行，与 macOS / Linux 的用法完全相同。

1. 安装 WSL（PowerShell 管理员）：`wsl --install`，默认装 Ubuntu，重启后设置用户名密码
2. 在 WSL 中安装 Docker Engine 并允许当前用户使用：
   ```bash
   curl -fsSL https://get.docker.com | sh
   sudo usermod -aG docker $USER   # 重新打开 WSL 终端后生效
   docker run --rm hello-world     # 验证
   ```
   新版 WSL 默认启用 systemd，Docker 会随 WSL 自动启动。
3. 在 WSL 中安装 mise，并在 `~/.bashrc` 末尾加上激活命令：
   ```bash
   curl https://mise.run | sh
   echo 'eval "$(~/.local/bin/mise activate bash)"' >> ~/.bashrc
   ```
4. **把代码放在 WSL 的文件系统里**（如 `~/dev/raku`），不要放在 `/mnt/c/...`：跨文件系统读写很慢，还会遇到换行符和文件权限问题
5. 克隆仓库后执行上面的 `mise install && mise run setup`；跑端到端测试前还需安装浏览器和系统依赖：`cd frontend && pnpm exec playwright install --with-deps chromium`
6. 编辑器：VS Code 安装「WSL」扩展后，在 WSL 终端里执行 `code .`；IntelliJ IDEA 直接打开 WSL 中的项目即可
7. 在 Windows 的浏览器里直接访问 http://localhost:5173 、http://localhost:8080 ，WSL2 会自动转发端口

> 不使用 WSL、直接在 Windows 上开发也可以：后台命令会自动改用 `mvnw.cmd`，但需要另外安装 Windows 版的 Git、mise 和 Docker Desktop。

## 常用命令（在仓库任意目录执行）

| 命令                   | 说明                                              |
| ---------------------- | ------------------------------------------------- |
| `mise run dev`         | 只启动前端，使用 MSW 模拟数据，不需要后台和数据库 |
| `mise run dev:api`     | 启动后台（:8080），自动拉起 PostgreSQL            |
| `mise run dev:web`     | 启动前端并连接本地后台（`/api` 代理到 :8080）     |
| `mise run lint`        | 前端 ESLint + 类型检查，后台代码格式检查          |
| `mise run test`        | 前端单元测试 + 后台集成测试（需要 Docker）        |
| `mise run test:e2e`    | 前端端到端测试                                    |
| `mise run build`       | 构建前端和后台                                    |
| `mise run api:gen`     | 根据后台 OpenAPI 生成前端接口类型（需先启动后台） |
| `mise run build:image` | 构建示例系统的生产镜像（Docker）                  |
| `mise tasks`           | 列出所有命令                                      |

也可以进入子目录直接用各自的工具，例如 `cd frontend && pnpm dev`、`cd backend && ./mvnw test`。

前后端联调：开两个终端，分别执行 `mise run dev:api` 和 `mise run dev:web`，然后打开 http://localhost:5173 。演示账号 `admin / admin123`（超级管理员）、`viewer / viewer123`（只读）、`user1`…`user10`（示例用户，密码同 viewer）。

- 接口文档：http://localhost:8080/swagger-ui.html
- 数据库：`localhost:5432`，库名、用户名、密码都是 `raku`

## 前后端约定

| 项目     | 约定                                                                                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 鉴权     | `Authorization: Bearer <JWT>`；未登录返回 401，无权限返回 403                                                                                                       |
| 权限码   | `模块:动作`，如 `customer:view`、`customer:edit`（框架自带 `system:*`）。各系统用 `PermissionProvider` Bean 声明（示例见 `backend/apps/sample/.../SamplePermissions.java`），角色在「角色管理」页面分配。前端 `Access` / `requirePermission` 与后端 `@PreAuthorize` 使用同一组字符串 |
| 分页     | 请求 `page`（从 1 开始）、`pageSize`、`sort=字段.asc` 或 `字段.desc`；响应 `{ list, total, page, pageSize }`                                                        |
| 错误     | `{ message, code, fieldErrors? }`；`message` 已按请求语言翻译，前端直接展示                                                                                         |
| 多语言   | 前端发送 `Accept-Language`。后台通用文案在 `raku-core` 的 `raku/messages*.properties`，业务文案在各系统的 `messages*.properties`（同名 key 以业务系统为准）         |
| 枚举     | 接口中一律小写（`admin`、`active`），数据库中大写                                                                                                                   |
| 接口类型 | 后台是唯一来源：改接口后执行 `mise run api:gen` 重新生成 `frontend/apps/sample/src/api/schema.d.ts`。前端枚举、表单字段、登录结构与后台不一致时会编译报错           |
| 表结构   | 只通过 Flyway 迁移脚本修改：`backend/apps/<系统>/src/main/resources/db/migration/V<n>__说明.sql`                                                                    |
| 路由约定 | 前端每个业务系统都需提供 `/`、`/login`、`/403` 路由（框架的守卫和页面会跳转到这些地址）                                                                             |

## 后台结构

```
backend/
├─ pom.xml                          根工程：统一依赖版本与构建插件
├─ framework/
│  ├─ raku-core/                    com.sorark.raku.core：统一错误、分页（Pageables）、多语言、OpenAPI
│  ├─ raku-security/                com.sorark.raku.security：JWT、401/403（配置项 raku.security.*）
│  ├─ raku-system/                  com.sorark.raku.system：登录、用户、角色与权限、操作日志、文件、后台任务（配置项 raku.system.*）
│  └─ raku-ai/                      com.sorark.raku.ai：AI 功能（粘贴内容填表、AI 助手），基于 Spring AI（配置项 raku.ai.*）
└─ apps/sample/                     com.sorark.sample
   ├─ customer/    业务示例：客户管理（实体、仓库、服务、接口）
   ├─ dashboard/   仪表盘
   ├─ config/      演示数据
   └─ SamplePermissions.java  本系统的权限码
└─ apps/pms/                        com.sorark.pms
   ├─ dept/        部署（树形）
   ├─ position/    役職
   ├─ employee/    社員（可关联登录账号 sys.app_user；可从社員画面创建账号，需要 employee:edit + system:user:edit）
   ├─ config/      开发用演示数据
   └─ PmsPermissions.java     本系统的权限码
```

**PMS 的本地开发**：`mise run pms:api`（后台 :8081，自动拉起 `backend/apps/pms/compose.yaml` 中的 PostgreSQL :5433，数据库 `pms`）、`mise run pms:web`（前端 :5174 连接后台）或 `mise run pms:dev`（前端 + MSW mock）；改接口后 `mise run pms:api:gen`。端口与 sample 不同，两个系统可以同时运行。

**系统管理（raku-system）**：表在 PostgreSQL 的 `sys` schema（`sys.app_user`、`sys.role` 等），由框架自带的 Flyway 迁移（`classpath:db/raku-system`）在业务系统迁移之前执行，两边版本号互不影响；业务表可以外键引用 `sys.app_user(id)`。token 只用于识别用户，权限每次请求按数据库中的角色计算，禁用账号或调整角色立即生效。系统中还没有用户时，用 `raku.system.bootstrap-admin-password` 创建超级管理员 `admin`。管理员不设定用户密码：新建用户、重置密码时发出**设置密码链接**（一次性，邀请 72 小时 / 重置 24 小时，`raku.system.password-link.*`），有邮箱时邮件发给本人（需要 `raku.system.base-url`，生产环境为环境变量 `APP_BASE_URL`），没有邮箱时在画面上生成链接由管理员转交；本人在 `/set-password` 页面设置密码。

- **操作日志**：接口加 `@AuditLog("模块.动作")` 即记录谁、何时、对什么、结果与耗时；实体加 `@Audited` 即在同一事务中记录字段级修改前后值。在「系统管理 → 操作日志」查看，单条数据的修改历史可嵌入业务页面（前端 `ChangeHistory`）。
- **文件上传**：`/api/files`。默认保存在本地目录 `raku.system.file.local-dir`（默认 `./data/files`），单个文件上限 `raku.system.file.max-size`（默认 20MB），只允许 `raku.system.file.allowed-extensions` 中的扩展名；下载需要登录。上线 AWS 前需提供基于 S3 的 `FileStorage` 实现（ECS 容器的本地磁盘不持久）。
- **后台任务**（`raku-system` 的 `job`）：导出、导入、定时批处理、发送通知等耗时处理。实现 `JobHandler<参数>` Bean（`type()`、`run(params, ctx)`），在业务接口中检查权限后调用 `JobService.submit(type, params)`，立即返回 `JobResponse`（202）。
  - 任务保存在 `sys.job`，由各服务器的 `JobWorker` 用 `for update skip locked` 领取执行，多台服务器也只执行一次；服务器重启不丢任务，心跳超时（`raku.system.job.stale-timeout`，默认 5 分钟）的任务被回收。
  - 以提交人的身份与语言执行（权限、创建人、文案照常），不在事务中执行（需要时调用 Service）。`ctx.progress(done, total)` 报告进度并检查取消，`ctx.writeResult(文件名, out -> ...)` 生成结果文件，`ctx.message(key, args...)` 写结果说明。CSV 用 raku-core 的 `CsvWriter` / `CsvReader`（UTF-8 BOM、防公式注入）。
  - 抛出 `ApiException` 视为业务错误（不重试）；其他异常按 `maxAttempts()` 重试（间隔 `raku.system.job.retry-delay`），最终失败时只显示通用信息，详情在服务器日志。
  - 定时任务：`raku.system.job.schedules: [{type, cron}]`（时区为 `raku.system.time-zone`），到时刻生成一条任务，多台服务器也只生成一条；停机期间错过的时刻不补做。
  - 任务名称的文案 key 为 `job.type.<type>`。`raku.system.job.enabled=false` 时本服务器不执行任务（集成测试中用 `JobWorker.runPending()` 同步执行）。
  - 查询 / 取消：`/api/jobs`（自己的任务；他人的需要 `system:job:view` / `system:job:edit`）。发送邮件见下一项。
- **发送邮件**（`raku-system` 的 `mail`）：`MailService.send(MailRequest.of(收件人, 标题, 正文))`，作为后台任务发送（调用方不等待 SMTP；在业务事务中调用时提交后才发送），连接失败等按 `raku.system.mail.max-attempts`（默认 3）重试，结果在任务中心查看。附件：`.attach(fileId[, 附件名])`（文件模块中的文件，任务参数只存文件 ID，发送时从 `FileStorage` 读取；合计上限 `raku.system.mail.max-attachment-size`，默认 10MB，超过时提交返回 413 `error.mailAttachmentTooLarge`；`MailService` 不检查文件访问规则，用户指定的附件由业务接口先用 `FileService.list(ids, auth)` 确认，示例见 sample 客户的「发送邮件」）。SMTP 用 Spring Boot 的 `spring.mail.*`，发件人 `raku.system.mail.from`；未配置时任务失败并提示。
  - 本地开发：`compose.yaml` 中的 Mailpit 接收邮件（不会真正发出），在 http://localhost:8025 查看。PostgreSQL 已在运行时后台不会再拉起其他服务，请执行一次 `docker compose up -d`。
  - 生产：环境变量 `MAIL_HOST`、`MAIL_PORT`、`MAIL_FROM`，需要认证时 `SPRING_MAIL_USERNAME` / `SPRING_MAIL_PASSWORD`（如 Amazon SES 的 SMTP 接口）。
- **系统内通知**（`raku-system` 的 `notification`）：`NotificationService.notify(用户ID集合, Notification.of("customer.shared", 参数...).link("/customers?keyword=x").withMail())`，顶栏铃铛显示。
  - 文字不在发送时生成：保存文案 key `notification.<type>` 与参数，按**查看者**的语言翻译，业务系统在 `messages*.properties` 中为三种语言定义文案（`{0}` `{1}` 插值）。
  - 与业务处理在同一事务中写入（回滚则不留下）；不通知操作人本人，已删除、已禁用的用户不通知。
  - `withMail()` 同时发邮件（有邮箱的人，每人一封）：作为**系统任务**发送（`JobOptions.SYSTEM`，不出现在操作人的任务中心，避免看到他人地址）；邮件语言为 `raku.system.notification.mail-locale`（为空时用操作人的语言），正文带 `raku.system.base-url` + 链接。
  - 接口：`/api/notifications`（自己的通知，`?unread=true`）、`/unread-count`、`/{id}/read`、`/read-all`。
  - 过期删除：保存 `raku.system.notification.retention`（默认 90 天），每天 `cleanup-cron`（默认 3:30，`-` 为不删除）由框架自带的定时任务删除。
  - 参数中要按查看者语言翻译的文案（如申请种类名）用 `Notification.message("approval.type.x")`。
- **承认（申请 → 多级承认）**（`raku-system` 的 `approval`）：每种申请实现一个 `ApprovalHandler<P>` Bean（`type()`、`payloadType()`、`summary`、`route`、`onApproved`，可选 `validate`、`subjectKey`、`snapshot`、`viewPermission`）。示例见 sample 的 `CreditLimitApproval`（与信限度額変更申請，两步）。
  - 承认路线由 `route()` 在提交、再申请时计算：每一步为 `ApprovalStepDef.permission(名称key, 权限码)`（有该权限的人，按当时的角色判断）或 `ApprovalStepDef.users(名称key, 用户ID)`（指定的人，如上司）；任意一人承认即进入下一步。申请人本人不能承认自己的申请；某一步除申请人外没有承认人时提交返回 400 `error.approvalNoApprover`。
  - 提交与再申请由业务系统的接口调用 `ApprovalService.submit(type, payload)` / `resubmit(id, version, payload)`（申请表单因种类而异，参数有类型）；承认、差し戻し（退回，申请人修改后再申请，从第 1 步重新开始）、却下（结束）、取下げ（申请人随时撤回）与一览、详细由框架的 `/api/approvals` 提供（`/inbox`、`/inbox/count`、`/processed`、`/mine`、全部、`/types`、`/{id}`、`/{id}/approve|return|reject|withdraw`，`{version, comment}`，差し戻し・却下必须写理由）。
  - 最后一步承认时 `onApproved` 与承认在同一事务中执行；申请后对象已被他人修改时抛出 `ApiException.conflict("error.approvalTargetChanged")`（承认整体取消，承认人差し戻し）。同一对象只允许一个进行中的申请时实现 `subjectKey`（重复提交返回 409 `error.approvalDuplicate`）。
  - 通知（铃铛 + 邮件）：提交・再申请・轮到下一步 → 该步的承认人（由权限决定的步骤发给明确拥有该权限的人，没有时发给超级管理员）；最终承认・差し戻し・却下 → 申请人；取下げ → 这一回已处理的人与正轮到的人。
- **AI 功能**（`raku-ai`，可选模块）：基于 Spring AI 2.1，框架只依赖通用的 `ChatModel` 接口，**用哪家模型由业务系统引入的 starter 决定**（sample 为 `spring-ai-starter-model-anthropic`，配置 `spring.ai.anthropic.*`，API Key 只用环境变量 `ANTHROPIC_API_KEY`）。Spring AI 的小版本与 Spring Boot 的小版本对应（2.1.x ↔ Boot 4.2.x），升级 Boot 前先确认。
  - 默认关闭（`raku.ai.enabled=false`）：开启后用户输入的内容会发送给外部的模型服务，由各系统明确开启；没有可用的模型时同样视为关闭。使用需要权限 `system:ai:use`（`raku.ai.permission`，空字符串为登录即可）。
  - **提示缓存**（默认打开，仅 Anthropic）：对话的每一轮（含每次工具调用后的再请求）都要重新发送系统提示和全部工具定义，工具多时有上万 token，而缓存读取的价格只有输入价的 1/10～1/20。框架通过 `AiDefaultsEnvironmentPostProcessor` 提供最低优先级的默认配置 `spring.ai.anthropic.chat.options.cache-options.strategy=SYSTEM_AND_TOOLS` 和 `multi-block-system-caching=true`（框架本身不依赖 Anthropic 的类，没有引入 Anthropic starter 或用命令行方式时配置项不被使用）：给最后一个工具定义和**第一条系统消息**加缓存标记；第二条系统消息（今天的日期、语言、可打开的画面一览，随用户 / 日期变化）不缓存，所以「工具定义 + 固定的系统提示」可在所有用户之间共享。`AiChatService` 中两条系统消息的顺序不能改（固定的在前）。不缓存对话内容：用户消息很短，报告草稿的数据是一次性的大块，缓存只会多付写入费用。关闭：`spring.ai.anthropic.chat.options.cache-options.strategy=NONE`。缓存前缀短于模型的最小长度（因模型而异）时标记会被忽略、不产生费用，所以工具很少的系统（如 sample）看不到命中。后台日志 `AI chat: …` 记录一次对话中所有模型调用的合计用量（`calls`、`promptTokens`、`completionTokens`、`cacheReadTokens`、`cacheWriteTokens`），可据此估算费用、确认缓存命中。
  - **工具循环由框架完成**：Spring AI 2.x 的模型（如 Anthropic）只返回「要调用的工具」，不在内部执行（循环在 `ChatClient` 里）；`AiChatService` 自己用 `ToolCallingManager` 执行工具并再次请求，直到得到回答（轮数上限 `raku.ai.chat.max-tool-calls` + 2）。自己完成循环的模型（命令行方式、测试替身）返回的是最终回答，不进入循环。测试：`AiPromptCacheApiTest`（真实的 Anthropic 模型对象经假的 Anthropic 服务，检查实际发出的请求）。
  - **命令行方式**（`raku.ai.cli.enabled=true`，不需要 API Key）：框架自带的 `CliChatModel`（`@Primary`）代替 starter 的模型，每次调用启动一个 `claude -p` 进程（约 2 秒），使用该命令行已登录的账号，所有 AI 功能（填表、筛选、报告、对话）照常工作。命令行只当「模型」用：工作目录是用后即删的临时目录，不加载任何设置，内置工具全部关闭（有附件时只开放对附件的 `Read`），系统提示、MCP 配置走临时目录的文件，用户的文字走标准输入（不进命令行参数）。**对话中的工具**通过 MCP（Streamable HTTP，`POST /api/ai/cli/mcp/{会话ID}`，只实现 `initialize / tools/list / tools/call`）暴露：命令行带着为本次调用签发的短时效 JWT 回调本系统，所以认证、权限（按数据库实时计算）、姓名代号与个人信息不发送、提案与图表收集都与 API 方式完全相同；会话是 128 位随机 ID、绑定发起对话的用户、对话结束即销毁，同一会话的工具调用串行执行，只接受本机且没有经过代理转发的请求。配置 `raku.ai.cli.*`：`command`（Windows 的 npm 版写 `claude.cmd`）、`timeout`、`max-concurrency`、`extra-args`、`mcp-base-url`。sample 用环境变量试用：`RAKU_AI_ENABLED=true RAKU_AI_CLI_ENABLED=true`（命令不在 PATH 时加 `RAKU_AI_CLI_COMMAND`）。
    - **只适合开发与小范围内部使用**：订阅账号是个人 / 席位的额度，不是服务器的服务账号，多人使用或常驻部署应使用 API Key（Anthropic API、Bedrock 等）；下面「Anthropic 侧零数据保留」不适用于订阅账号，使用前确认数据保护要求。命令行要事先安装；认证用这台机器上已登录的账号，或用下一条的令牌。
    - **用订阅令牌、不依赖运行机器上的登录信息**：`raku.ai.cli.oauth-token`（在任意一台能登录的电脑上执行 `claude setup-token` 生成 `sk-ant-oat01-…` 长期令牌）。设置后框架启动命令行时只注入 `CLAUDE_CODE_OAUTH_TOKEN`，每次调用用一个空的配置目录（`CLAUDE_CONFIG_DIR`，不读也不写这台机器的 `~/.claude`），并去掉环境中的 `ANTHROPIC_API_KEY` / `ANTHROPIC_AUTH_TOKEN` / `CLAUDE_CODE_USE_BEDROCK|VERTEX|FOUNDRY`，所以换电脑只需带上令牌。**令牌等同于账号的登录凭证，不能提交**：sample 启动时读取仓库根目录的 `raku-ai.local`（`.gitignore` 的 `*.local`，格式见可提交的 `raku-ai.local.example`：`raku.ai.enabled`、`raku.ai.cli.enabled`、`raku.ai.cli.oauth-token`），换电脑时把这个文件安全地复制过去；服务器上用环境变量 `RAKU_AI_CLI_OAUTH_TOKEN` 或密钥管理。令牌在日志与配置输出中显示为 `******`，也不会进命令行参数。命令行失败的原因（令牌无效 / 过期等）写在后台日志的 `AI CLI exited with …` 中。**模型**：`raku.ai.cli.model`（别名 `haiku` / `sonnet` / `opus` 或完整的模型 ID，sample 的环境变量为 `RAKU_AI_CLI_MODEL`，服务器 `deploy/.env` 的 `AI_CLI_MODEL`）是所有功能的默认；按功能指定的 `raku.ai.chat.model` / `report.model` / `form-fill.model` 优先；都不设置时用命令行自己的默认模型（随命令行版本和账号变化，建议明确指定）。日志 `AI chat:` 的 `model` 是用量最多的那个模型（命令行内部的辅助步骤可能用到更小的模型），`calls` 是命令行报告的轮数（每轮一次模型调用），缓存读取 / 写入 token 单独记录，与 API 方式口径一致。测试基类显式关闭 AI，本机的 `raku-ai.local` 不影响测试。
    - 测试用纯 Java 的假命令行 `FakeCli`（sample 测试，三个平台通用）：`CliChatModelTest`（参数、提示、附件、失败与超时）、`CliToolBridgeTest`（会话、令牌、MCP）、`AiCliApiTest`（真实端口 + 认证 + 完整对话流程）。
  - **粘贴内容填表**：`POST /api/ai/form-fill`（multipart：`request` 为项目定义与文字，`file` 为可选的图片 / PDF，按文件内容判断类型）。模型只返回 `[{name, value}]`（结构化输出），后台按项目种类转换和校验（不在项目中的名称、不在选项中的值、格式不对的日期 / 金额都丢弃），只返回结果、不保存；操作日志记为 `ai.formFill`，用量（token 数）写在应用日志中。前端 `SchemaForm` / `ModalForm` 设 `aiFill` 即可（见 `frontend/README.md`）。
    - 填表的模型可单独指定 `raku.ai.form-fill.model`（sample 为 `claude-haiku-5-5`：读取项目是简单任务，用便宜、快的模型），为空时用 starter 的默认模型。
  - **自然语言筛选**：`POST /api/ai/search`（JSON，与填表相同的项目定义 + 一句话），模型读取为列表的筛选条件（相对日期按业务时区的今天换算），按项目种类校验后返回，不查询数据；与填表使用同一个模型（`raku.ai.form-fill.model`），操作日志 `ai.search`。前端 `SearchForm` 设 `aiSearch` 即可。
  - **AI 助手（对话）**：顶栏的按钮（`AppShell` 自带，`/api/ai/settings` 的 `chat` 为 true 时显示；关闭用 `raku.ai.chat.enabled=false`）。`POST /api/ai/chat`：回答关于系统中数据的问题、告诉用户在哪个画面操作，也可以**提出修改（用户确认后才执行）**。对话不保存在服务器，前端每次带上最近的对话（`raku.ai.chat.max-messages`，默认 20 条）与当前用户有权限的画面（菜单的标题与路径），回答中只允许系统内的链接 `[文字](/路径)`。操作日志记为 `ai.chat`。
    - AI 通过**工具**（`AiTool<P>` Bean）查询数据：`name`、`description`（英文，给 AI 看）、参数 record（组件都可省略，用 `@JsonPropertyDescription` 说明）、`permission()`（没有该权限的用户不提供这个工具）、`call(params)`。工具以当前用户的身份同步执行，Service 中的权限检查照常有效；一次回答最多调用 `raku.ai.chat.max-tool-calls`（默认 10）次。返回专用的精简 record（只含回答需要的项目，可带画面路径作为链接），不要直接返回画面用的 DTO。框架自带 `search_approvals`（承认待ち / 申请一览 / 処理済み / 全部申请）；sample 的示例为 `CustomerAiTool`（`search_customers`）。
    - **修改提案**（`AiAction<P>` Bean）：`propose(params)` 只校验并读取当前值，返回 `AiProposal(title, changes, params)`（`params` 中的 `version` 按当前数据填写，参数中名为 `version` 的项目不给 AI 看）；标题和变更前后的值只显示给用户，AI 只知道改了哪些项目。用户在对话面板中按「确认执行」后，前端把 `params` 原样发送到 `POST /api/ai/actions/{name}`（操作日志 `ai.action`），框架检查 `permission()` 后调用 `execute(params)`。execute 必须自己完成全部校验（参数来自前端），一般直接调用业务 Service（与画面相同的校验、乐观锁、修改历史）；提案后数据被他人修改时为 409。框架自带 `process_approval`（承认・差し戻し・却下，承认辅助），sample 的示例为 `UpdateCustomerAction`（客户的等级、状态）。一次回答最多 5 个提案。
    - **个人信息**：结果 record 中姓名的组件加 `@AiSensitive(NAME)`，发给 AI 的是代号 `[[P:xxxxxxxx]]`（HMAC，密钥每次启动随机生成），回答中的代号由前端换回姓名（`names`）；年龄、出生年月日、口座信息等加 `@AiSensitive`（默认 `OMIT`，不发送），或者干脆不放进结果 record。对话的模型可单独指定 `raku.ai.chat.model`。
  - **分析（统计图表）**：统计用专门的 `AiTool`，在 Service 中用 `JdbcClient` 写**预先定义的**聚合 SQL（AI 只选择统计方式、填参数，不写 SQL；原生 SQL 记得 `deleted_at is null`、按业务时区换算日期），返回 `AiChart.of(标题, 单位, 分类, 系列)`（最多 60 个分类、5 个系列；分类是人名时 `.withPersonCategories()`，发给 AI 的是代号）。AI 收到同样的数字和图表 ID，在回答中写 `[[chart:C1]]` 指定显示位置；响应的 `charts` 只含回答中引用的图表，**画面上的数字直接来自工具的结果，不是 AI 写的**。sample 的示例为 `CustomerStatsTool`（`customer_statistics`：按等级 / 状态 / 登录月统计件数或信用额度）。
  - **报告草稿**（`AiReport<P>` Bean）：`type`、参数 record、`permission()`、`data(params)`（报告用的统计数据，一般组合统计工具的 `AiChart`）、`instructions(params)`（英文，写给 AI 的结构要求）、`fileName(params)`。`POST /api/ai/reports/{type}`（body 为参数，202 返回 `JobResponse`，操作日志 `ai.report`）作为后台任务 `ai.report` 执行：以提交人的身份重新检查权限后取数据，AI 写出 Markdown（数据中的图表由框架换成 Markdown 表格，代号换回姓名），结果文件 `<fileName>.md`，在任务中心下载。数据超过 `raku.ai.report.max-data-length`（默认 200000 字）返回 `error.aiReportTooLarge`；模型可单独指定 `raku.ai.report.model`。报告只是草稿，数字以表格（来自数据库）为准。sample 的示例为 `CustomerOverviewReport`（`customer.overview`）。
  - 数据保护：系统中保存的姓名、年龄、出生年月日、口座信息不发给 AI（对话的工具结果按上面的规则处理，新增工具时必须遵守）；粘贴填表时用户自己粘贴的内容不做处理，画面上提示不要粘贴不必要的个人信息。Anthropic 侧使用零数据保留（ZDR）。
- 测试中用替身 `ChatModel`（sample 的 `StubChatModel`），不调用外部服务。
  - 可查看详细的人：申请人、各步骤的承认人、`viewPermission` 的人、`system:approval:view`（查看所有申请）。文案：种类名 `approval.type.<type>`、步骤名为 `nameKey`。

在业务系统中新增一个模块：在 `com.sorark.<系统>.<模块>` 下按 `customer/` 的结构建 实体 / Repository / Service / Controller / Dtos，写 Flyway 迁移脚本，接口加 `@PreAuthorize`，在本系统的 `PermissionProvider` 中登记新权限码，然后补集成测试（详见 `.claude/skills/crud-module`）。

## 测试服务器

测试阶段部署在自有 Linux 服务器上，提供公网访问（自动 HTTPS + 整站访问密码），结构与将来的 AWS 架构一致。步骤见 [deploy/README.md](deploy/README.md)。

## 生产部署

目标架构（AWS）：CloudFront 统一入口，`/*` 指向 S3 上的前端静态文件，`/api/*` 经 ALB 转发到 ECS Fargate 上的后台容器，数据库用 RDS for PostgreSQL，密钥放在 Secrets Manager。

**前端**：`mise run build:web` 生成各系统的 `frontend/apps/<系统>/dist`，上传到 S3。前端与后台同域名，不需要跨域配置。

**后台**：`mise run build:image` 构建示例系统的镜像 `raku-sample-api` 和 `raku-sample-web`（基于 `backend/apps/sample/Dockerfile`、`frontend/apps/sample/Dockerfile`；在 Apple Silicon 上构建即为 arm64，可直接运行在 AWS Graviton 上）。镜像默认启用 `prod` 配置（`backend/apps/sample/src/main/resources/application-prod.yaml`）：

| 环境变量                                 | 说明                             |
| ---------------------------------------- | -------------------------------- |
| `DB_URL` / `DB_USERNAME` / `DB_PASSWORD` | 数据库连接，**必填**             |
| `APP_JWT_SECRET`                         | JWT 密钥，至少 32 字节，**必填** |
| `APP_DEMO_DATA`                          | 是否写入演示数据，默认 `false`   |
| `DB_POOL_SIZE`                           | 数据库连接池大小，默认 10        |

缺少必填项时容器会直接启动失败，不会带着错误配置运行。`prod` 配置还会：日志输出为 JSON（ECS 格式，便于 CloudWatch 检索）、按 `X-Forwarded-*` 识别 HTTPS 与客户端 IP、关闭 Swagger 接口文档。健康检查地址为 `/actuator/health`。

本地模拟生产环境运行：

```bash
mise run build:image
docker run --rm -p 8081:8080 \
  -e DB_URL=jdbc:postgresql://host.docker.internal:5432/raku -e DB_USERNAME=raku -e DB_PASSWORD=raku \
  -e APP_JWT_SECRET=local-test-secret-at-least-32-bytes!! raku-sample-api
```

**数据库版本**：本地 `compose.yaml` 与测试使用 PostgreSQL 18，与 RDS 正式支持的大版本保持一致。升级大版本前，先确认 RDS 已正式支持。

## 提交规范

提交时由 lefthook（配置见 `lefthook.yml`）自动执行：前端 ESLint + Prettier，后台 Spotless（palantir-java-format），只处理本次改动的文件。提交信息由 cog 检查，需符合 [Conventional Commits](https://www.conventionalcommits.org/)，例如 `feat: 新增角色管理`。用 scope 标明改的是框架还是哪个系统：`feat(framework): ...`、`fix(pms): ...`。

## 分支与 CI

仓库：`github.com/sorark/pms`（私有）。**不直接推送到 main**，按以下流程开发：

```bash
git switch main && git pull
git switch -c feat/pms-budget        # 分支名：feat/ fix/ chore/ + 简短说明
# ……开发、提交……
git push -u origin feat/pms-budget   # 推送后在 GitHub 上提 PR，CI 通过后合并（建议 Squash and merge）
```

- **本地拦截**：向 main 推送会被 lefthook 的 pre-push 钩子拦下（紧急情况 `git push --no-verify`）。
- **CI**（`.github/workflows/ci.yml`）：每个 PR 都会运行（也可在 Actions 页面手动运行，此时全部检查都跑）；为节省 Actions 分钟数，合并到 main 后不再重跑。按改动路径只跑相关部分：前端是 ESLint、类型检查、单元测试、构建，端到端测试按系统并行（只改 `apps/<系统>` 时只跑该系统，框架或前端根目录的依赖、配置有改动时全部跑）；后台是格式检查、编译、集成测试，Dockerfile、pom.xml、`application*.yaml`、`mise.toml` 等改动时还会构建后台镜像并用生产配置启动检查。最后的「CI 结果」汇总全部检查。CI 运行在公司的自建 runner 上（标签 `self-hosted` + `Linux`，需要 Docker 与免密 sudo，不消耗 GitHub 的 Actions 分钟数）；runner 只有 1 个时各任务按顺序执行，runner 停止时 CI 会一直排队。
- **代码负责人**（`.github/CODEOWNERS`）：框架、工程配置的改动需要框架负责人审核。

> 组织目前是 GitHub Free，私有仓库不支持服务器端的分支保护和 CODEOWNERS 强制审核。升级到 GitHub Team 后，在仓库 Settings → Rules → Rulesets 为 `main` 开启：禁止直接推送和强制推送、必须通过 PR 合并、必需检查「CI 结果」、需要代码负责人审核。
