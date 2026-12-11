# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概况

公司 sorark 的中后台系统单仓库（GitHub 私有仓库 `sorark/pms`，本地目录名 `raku`）。包含：

- **raku 框架（基盘）**：所有业务系统共用。前端 `frontend/packages/framework`（npm 包 `@sorark/raku`），后台 `backend/framework/raku-core`、`raku-security`（Java 包 `com.sorark.raku.*`）。
- **业务系统**：`frontend/apps/<系统>` + `backend/apps/<系统>`，Java 包 `com.sorark.<系统>`，Maven artifactId `raku-<系统>`。现有 `sample`（框架用法示例 + 框架回归测试）；正在开发的 IT 公司项目/人员/费用/预算管理系统叫 **pms**。

计划：pms 开发完成后，用 git filter-repo 把框架 + sample 拆到新仓库 `sorark/raku` 并发布版本包，pms 改为按版本引用。之后新系统从模板生成，不复制 pms。**因此现在就要保证框架里不出现任何业务概念。**

技术栈：React 19 + TypeScript 6 + Vite 8 + Tailwind v4 + shadcn/ui（Radix）+ TanStack Router/Query/Table v9 + react-hook-form + zod 4 + ky + Zustand + i18next + MSW；Spring Boot 4.2 + Java 25 + Maven + PostgreSQL 18 + Flyway + Spring Security（HS256 JWT）+ springdoc。工具版本由根目录 `mise.toml` 管理，前端依赖版本只在 `frontend/pnpm-workspace.yaml` 的 `catalog` 中定义（各 package.json 写 `"catalog:"`）。TypeScript 暂停在 6.0（typescript-eslint 尚不支持 7）。

开发平台为 macOS 和 Windows（WSL2），所有脚本与工具都必须跨平台。

## 常用命令

统一入口（仓库任意目录）：`mise run dev`（sample 前端 + MSW mock）、`mise run dev:api`（sample 后台 :8080，自动拉起 compose.yaml 中的 PostgreSQL）、`mise run dev:web`（前端连真实后台）；PMS 为 `mise run pms:dev` / `pms:api`（:8081，数据库 `backend/apps/pms/compose.yaml` :5433）/ `pms:web`（:5174）/ `pms:api:gen`、`mise run lint`、`mise run test`、`mise run test:e2e`、`mise run build`、`mise run api:gen`、`mise tasks`。

前端（`frontend/` 下）：

```bash
pnpm lint && pnpm typecheck
pnpm test                                              # vitest，项目名 framework / sample
pnpm vitest run apps/sample/src/services/customers.test.ts # 单个文件
pnpm vitest run --project framework -t '用例名'         # 单个项目 / 按名称过滤
pnpm test:e2e                                           # Playwright（自动启动 mock 模式的 dev server）
pnpm --filter raku-sample exec playwright test -g '用例名'
pnpm --filter @sorark/raku ui:add <组件>                # 向框架添加 shadcn 控件（自动改写 @/ 导入）
```

后台（`backend/` 下，集成测试需要 Docker）：

```bash
./mvnw spotless:apply                                   # 格式化（palantir-java-format）
./mvnw test
./mvnw -pl apps/sample -am test -Dtest=CustomerApiTest -Dsurefire.failIfNoSpecifiedTests=false
./mvnw -pl apps/sample -am test -Dtest='CustomerApiTest#methodName' -Dsurefire.failIfNoSpecifiedTests=false
```

改完后台接口后：启动后台，执行 `mise run api:gen` 重新生成 `frontend/apps/<系统>/src/api/schema.d.ts`（生成文件，勿手改；`routeTree.gen.ts` 同理）。

## 框架与业务系统的边界（必须遵守）

- 依赖方向只能是「业务系统 → 框架」。框架不能引用业务系统，业务系统之间不能互相引用。前端由 `frontend/eslint.config.js` 的 `no-restricted-imports` 检查，后台由 Maven 模块依赖保证。
- 业务系统只用框架的公开入口：`@sorark/raku/ui/*`、`/pro`、`/layout`、`/core`、`/i18n`、`/pages`、`/system`、`/mocks`、`/testing`、`/styles.css`（见 `packages/framework/package.json` 的 `exports`）。框架内部用相对路径导入，不用 `@/`。
- 不复制、不修改框架代码到业务系统。定制用主题 token、组件属性、配置项（`raku.security.*`）或覆盖 Bean（框架 Bean 都是 `@ConditionalOnMissingBean`）。
- 需要改框架时：在 `framework/` 中修改，**不能引入业务概念**，新能力要在 sample 中用一遍并有测试，所有系统的测试都要通过。业务专属组件放 `apps/<系统>/src/components/`，第二个系统也需要时再移入框架。

## 架构要点

**后台框架通过 Spring Boot 自动配置生效**（`META-INF/spring/...AutoConfiguration.imports`），业务系统引入依赖即可：
- `raku-core`：`GlobalExceptionHandler` 把异常统一转为 `ErrorResponse{message, code, fieldErrors}`；业务里抛 `ApiException.notFound/conflict/badRequest(code)`（需要插值参数时用构造函数 `new ApiException(status, code, args...)`），错误属于某个输入项（编码重复、引用的数据不存在等）时加 `.withField("roleIds")`（明细行中某行的项目用 `withField("lines[1].quantity")`），响应带 `fieldErrors`，前端表单显示在该字段下；不属于某一项的业务错误（项目间检查「至少填一项」等）不加 `withField`，前端 `SchemaForm` 显示在表单上方的提示框中（前端 zod `.refine` 不指定 path 同理，指定 path 则显示在该项下），`code` 是 messages 的 key。`PageResult.of(page, mapper)` 生成分页响应。`I18nConfig` 按 `Accept-Language` 选语言（zh_CN/ja/en，默认 en）。`FrameworkMessagesEnvironmentPostProcessor` 把框架的 `raku/messages*.properties` 追加到 `spring.messages.basename`，业务系统的 `messages*.properties` 同名 key 优先。`OpenApiConfig` 把非 null 的响应字段标为 required，使生成的前端类型不带多余的 `?`。
- `raku-security`：无状态 JWT（`TokenService`），401/403 返回 JSON，默认放行路径见 `RakuSecurityProperties.DEFAULT_PUBLIC_PATHS`。`JwtAuthenticationConverter` Bean 可被替换。
- `raku-system`：登录（`/api/auth/*`，失败锁定、改密码）、**设置密码链接**（管理员不设定密码：新建用户后发邀请链接、重置密码也发链接；`POST /api/system/users/{id}/password-link`（`delivery: mail` 邮件发给本人，需要邮箱、`raku.system.base-url` 与发件人；`link` 在画面上只显示一次，由管理员转交），令牌只存 SHA-256、一次性，有效期 `raku.system.password-link.invite-ttl/reset-ttl`（72h / 24h），新链接使之前未使用的失效；本人在不需要登录的 `/set-password` 页面（`SetPasswordPage`）设置；没有密码的用户不能登录，`UserResponse.passwordSet` 为 false；前端 `PasswordLinkDialog`，mock 用 `system.issuePasswordLink`；不提供「忘记密码」）、用户 / 角色（`/api/system/*`；选择用户的下拉框选项 `/api/system/users/options`，需要的权限由 `raku.system.user-options-permission` 决定（默认 `system:user:view`，空字符串为登录即可；sample 设为空），前端用 `userRemoteOptions`，mock 用 `createSystemMocks({ userOptionsPermission })`）。表在 `sys` schema，框架自带独立 Flyway（`db/raku-system`）先于业务迁移执行。权限码由各模块的 `PermissionProvider` Bean 声明，角色（数据库）勾选权限，超级管理员角色 `admin` 为 `*`；替换了 JWT 转换器：token 只识别用户，**每次请求按数据库角色计算权限**，所以禁用/调权立即生效。业务系统可实现 `RoleSource` Bean 按自己的规则（如部门、职位）自动分配角色：有效角色 = 手动 ∪ 自动，鉴权、`/me`、`PermissionHolders`、用户画面都包含自动角色，内置角色不能自动分配，规则使用中的角色不能删除（mock 用 `createSystemMocks({ roleSource })`；pms 的实现是「权限规则」`PmsRoleSource`：部署（可含下位）× 役職（可「以上」）× 社員種別 → 角色，在角色管理画面的「自动分配」列与设置对话框中维护，权限沿用 `system:role:view/edit`）。接口用 `@PreAuthorize("hasAuthority('customer:edit')")`。业务代码可注入 `SysUserRepository` 等读取用户。**框架没有部门**：用户只是登录账号（账号、姓名、邮箱、角色），部门、员工等组织数据由各业务系统自己管理（pms 的部署、社员）。
- **操作日志与变更记录**（raku-system `audit`）：Controller 写操作加 `@AuditLog(value = "customer.update", target = "customer")`，记录操作人、对象（路径变量 `id`，新建时自动取新实体 ID）、IP、成功与否、错误码、耗时，写入 `sys.audit_log`（不参与业务事务）。实体加 `@Audited("customer")` 后，新增/修改/删除的字段级前后值由 Hibernate 监听器在同一事务写入 `sys.audit_change`（集合字段也记录；敏感或噪声字段加 `@AuditIgnore`）。查询接口 `/api/system/audit-logs`、`/api/system/audit-changes?entityType=&entityId=`（权限 `system:audit:view`）。
- **乐观锁（排他控制）**：可编辑的实体加 `@Version private long version;`，响应 DTO 返回 `version`，更新请求带回读取时的 `version`；Service 更新前 `OptimisticLock.check(request.version(), entity.getVersion())`，修改后 `repository.flush()` 再组装响应（返回新的 version）。不一致返回 409 `error.optimisticLock`；同时刻并发保存由 JPA `@Version` 在数据库层拦截，同样映射为 409。不应影响他人编辑的字段（如最后登录时间）加 Hibernate `@OptimisticLock(excluded = true)`。**删除也检查版本**：`DELETE /api/xxx/{id}?version=N`（`@RequestParam long version`，缺少返回 400），Service 删除前同样 `OptimisticLock.check`。前端：编辑表单的 defaultValues 带上 `version`；删除时 `remove.mutateAsync(row.original)`（`createCrudHooks` 的 `remove(id, version)`）；冲突时框架自动提示并刷新列表；mock 用 `checkVersion`（删除用 `checkVersion(request, current, versionParam(request))`）。
- **创建 / 更新信息**：业务实体继承 raku-system 的 `AuditableEntity`，自动填写 `created_at/created_by/updated_at/updated_by`（操作人取登录用户，初始化数据等为空；只有 `@OptimisticLock(excluded = true)` 字段变化（如最后登录时间）不算更新，集合字段变化算更新）。响应 DTO 返回 `createdAt/createdByName/updatedAt/updatedByName`，姓名用 `UserNames`（列表一次批量查询，含已删除用户）。前端列表用 `@sorark/raku/pro` 的 `UpdatedInfo` 显示「最后更新」，类型 `AuditFields`；mock 用 `seeded`、`system.created/touched`。字段级的修改前后值仍看修改历史。
- **逻辑删除**：业务数据默认不物理删除。实体加 `@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")`，`repository.delete()` 只写入删除时间，JPA/JPQL/Specification 查询自动排除已删除数据；迁移中加 `deleted_at timestamptz`，原来的唯一约束改为部分唯一索引（`create unique index ... where deleted_at is null`，需要不区分大小写时用 `lower(...)`）；实体的 `@ElementCollection` 表也要加 `deleted_at`，主键改为同样的部分唯一索引。**用 `JdbcClient` 写原生 SQL（报表等）时不会自动过滤，必须手动加 `deleted_at is null`。** 框架的用户、角色及示例客户已采用；文件仍为物理删除。
- **后台任务**（raku-system `job`）：耗时处理（导出、导入、定时批处理、通知）实现 `JobHandler<P>` Bean，业务接口检查权限后 `JobService.submit(type, params)` 返回 `JobResponse`（202）。任务在 `sys.job`，`JobWorker` 用 skip locked 领取（多台服务器只执行一次、重启不丢、心跳超时回收），以提交人的身份与语言、在事务外执行；`ctx.progress/checkCancelled/message/writeResult`；`ApiException` 不重试，其他异常按 `maxAttempts()` 重试。定时任务配 `raku.system.job.schedules`。名称文案 `job.type.<type>`。CSV 用 raku-core `CsvWriter/CsvReader`。集成测试中 `raku.system.job.enabled=false`，用 `JobWorker.runPending()` 同步执行。前端 `useSubmitJob(api)` 提交，顶栏任务中心（AppShell 自带）显示进度并在结束时通知，`/jobs` 路由用 `JobsPage`；mock 用 `system.submitJob`。示例见 sample 客户的导出 / 导入。
- **发送邮件**（raku-system `mail`）：`MailService.send(MailRequest.of(to, subject, text))`（附件 `.attach(fileId[, 附件名])`，文件模块中的文件，合计上限 `raku.system.mail.max-attachment-size`；不检查文件访问规则，用户指定的附件由业务接口先用 `FileService.list(ids, auth)` 确认），作为后台任务发送（失败按 `raku.system.mail.max-attempts` 重试），SMTP 为 `spring.mail.*`、发件人 `raku.system.mail.from`；本地开发用 compose.yaml 的 Mailpit（http://localhost:8025）。集成测试中由 `RecordingMailSender` 代替 SMTP。示例见 sample 客户的「发送邮件」。
- **系统内通知**（raku-system `notification`）：`NotificationService.notify(userIds, Notification.of(type, args...).link("/路径").withMail())`，顶栏铃铛（AppShell 自带）显示，`/notifications` 路由用 `NotificationsPage`。参数中要按查看者语言翻译的文案用 `Notification.message(key)`。文字按查看者语言翻译（`messages*.properties` 的 `notification.<type>`）；同一事务写入，不通知操作人本人和禁用用户；`withMail()` 的邮件作为系统任务发送（`JobOptions.SYSTEM`），语言 `raku.system.notification.mail-locale`，链接前缀 `raku.system.base-url`；过期（默认 90 天）由框架定时删除。mock 用 `system.notify`。示例见 sample 客户的「分享给同事」。通知「有某权限的人」时用 `PermissionHolders.recipients(permission, exclude)`（明确拥有该权限的启用用户，没有时为超级管理员；mock 为 `system.permissionRecipients`）。
- **承认**（raku-system `approval`）：每种申请实现 `ApprovalHandler<P>` Bean（`summary`、`route`（`ApprovalStepDef.permission/users`，多级）、`onApproved`（最终承认时同一事务），可选 `validate`、`subjectKey`（同一对象一个进行中）、`snapshot`（对比用当前值）、`viewPermission`）。提交 / 再申请由业务接口调用 `ApprovalService.submit(type, payload)` / `resubmit(id, version, payload)`；承认・差し戻し（退回后再申请从第 1 步重新开始）・却下・取下げ与一览由框架 `/api/approvals` 提供，通知自动发送。申请人不能承认自己的申请。业务画面要显示对象「申请中」或申请中禁止编辑对象时，用 `ApprovalService.active(type, subjectKeys)` 批量取进行中的申请（mock 为 `system.activeApproval`）。申请后对象被他人修改时 `onApproved` 抛 `ApiException.conflict("error.approvalTargetChanged")`。前端 `ApprovalsPage` / `MyRequestsPage` / `ApprovalDetailPage types={defineApprovalTypes({...Detail, Resubmit})}` + `approvalMenuItems`（菜单项 `badge` 显示件数），变更前后用 `ChangeDiff`；mock 用 `createSystemMocks({ approvalTypes })`、`system.submitApproval/resubmitApproval`。示例见 sample 的与信限度額変更申請。
- **文件**（raku-system `file`）：`POST /api/files`（multipart `file`）返回文件信息，业务表只存文件 ID；下载 `GET /api/files/{id}/content`（附件形式）。内容存放在 `FileStorage`（默认 `LocalFileStorage`，目录 `raku.system.file.local-dir`；上 AWS 时提供 S3 实现 Bean），大小与扩展名白名单见 `raku.system.file.*`，访问规则可通过 `FileAccessPolicy` Bean 替换。
- **AI**（可选模块 `raku-ai`，Spring AI 2.1）：框架只依赖 Spring AI 的 `ChatModel`，模型厂商由业务系统引入的 starter 决定（sample 为 `spring-ai-starter-model-anthropic`，Key 只用环境变量）。默认关闭 `raku.ai.enabled=false`，权限 `system:ai:use`（`raku.ai.permission`）。Anthropic 的**提示缓存默认打开**（`AiDefaultsEnvironmentPostProcessor`：缓存工具定义 + 第一条系统消息，`AiChatService` 的两条系统消息顺序不能改；关闭用 `spring.ai.anthropic.chat.options.cache-options.strategy=NONE`）；**对话的工具循环由框架完成**（Spring AI 2.x 的模型不在内部执行工具，`AiChatService` 用 `ToolCallingManager` 执行并再次请求），日志 `AI chat:` 记录合计用量与缓存命中。也可用**命令行方式**代替 API Key（`raku.ai.cli.enabled=true`：框架的 `CliChatModel` 每次调用启动 `claude -p`，对话中的工具通过 `/api/ai/cli/mcp/{会话}` 以 MCP 回调，权限与个人信息规则不变；令牌用 `raku.ai.cli.oauth-token`（`claude setup-token` 生成，等同登录凭证，只放不提交的 `raku-ai.local` 或密钥管理，不依赖机器上的登录信息）；仅限开发与小范围内部使用，详见 README）。粘贴内容填表：前端 `SchemaForm`/`ModalForm` 的 `aiFill`，后台 `POST /api/ai/form-fill`（只返回读取结果、不保存，值按项目种类在后台校验）；自然语言筛选：`SearchForm` 的 `aiSearch`（`placeholder` 写各画面的例句；`expression`：项目表达不了的条件由 AI 写成业务系统定义的条件式，存在筛选值 `name`/`labelName` 中、检索栏下显示为可删除的标签，由业务系统的一览接口检查并执行），后台 `POST /api/ai/search`（只返回条件，另返回 `expression` 与没能转换的部分 `unmatched`（画面提示）；mock 的 `aiSearch` 可返回 `MockSearchResult`；mock 用 `createSystemMocks({ aiSearch: optionLabelSearch })`）；mock 用 `createSystemMocks({ aiFormFill: labelValueFormFill })`；测试用替身 `ChatModel`，不调用外部服务。业务系统不直接引用 Spring AI 类型。填表的模型单独配置 `raku.ai.form-fill.model`（sample 为 Haiku 5.5）。AI 助手（对话）：顶栏按钮（AppShell 自带），后台 `POST /api/ai/chat`，AI 通过 `AiTool<P>` Bean 查询数据（以当前用户身份执行，`permission()` 不满足时不提供；框架自带 `search_approvals`，示例 sample 的 `CustomerAiTool`）；修改只能**提案**：`AiAction<P>` Bean 的 `propose`（只校验、读取当前值，填写 `version`）→ 用户在面板中确认 → `POST /api/ai/actions/{name}` 调用 `execute`（自己完成全部校验，一般调用业务 Service；框架自带 `process_approval`，示例 sample 的 `UpdateCustomerAction`）。mock 用 `createSystemMocks({ aiChat, aiActions })`（`screenGuideChat` 按画面名称回答）。分析：统计用 `AiTool` 执行预先定义的 SQL 返回 `AiChart`（AI 不写 SQL（例外：业务系统明确设计的只读视图查询，如 pms 的 `query_database`）；工具执行的查询可放 `AiQuery` 显示在回答下方；回答中 `[[chart:C1]]` 处显示图表，数字来自数据库，示例 sample 的 `CustomerStatsTool`）；报告草稿用 `AiReport<P>` Bean（`data` + `instructions`），`POST /api/ai/reports/{type}` 作为后台任务生成 Markdown，前端 `AiReportButton`（示例 `CustomerOverviewReport`），mock 用 `createSystemMocks({ aiReports })`。**系统中保存的姓名、年龄、出生年月日、口座信息不发给 AI**：工具结果用专用的精简 record，姓名加 `@AiSensitive(NAME)`（发送代号，前端换回姓名），其他个人信息加 `@AiSensitive`（不发送）或不放进结果（粘贴填表中用户自己粘贴的内容除外，只在画面提示）。
- **PMS 的 AI**（`backend/apps/pms/.../ai`，引入 `raku-ai`，配置同 sample：`raku.ai.*`、`ANTHROPIC_API_KEY` / 命令行方式的 `raku-ai.local`）：AI 助手通过 `AiTool` 查询，一个业务模块一个类——`search_partners`、`search_employees`、`search_orders`（指定 `number` 时带明细行）、`search_invoices`（同）、`search_payments`、`receivable_summary`、`list_organization`，统计图表 `order_statistics` / `invoice_statistics` / `headcount_statistics`（`StatsSupport` 执行预先定义的聚合 SQL，文案在 `messages*.properties` 的 `ai.*`，三种语言）。规则：**`permission()` 与画面一致**（取引先 `partner:view`、社员 `employee:view`、受注 `order:view`、请求书・入金・売掛金 `invoice:view`）；工具复用业务 Service 的 `list` / `get`；参数用编码（取引先编码、社员编码、部署编码、受注番号、请求番号），由 `AiLookup` 换成 ID，找不到时让 AI 知道哪个编码有问题；**个人信息**：社员 / 营业担当 / 明细行里的社员姓名加 `@AiSensitive(NAME)`，性别、出生年月日、邮箱、电话、住址、口座、登录账号、取引先联系人不放进结果；一次最多 20 行并返回总件数；金额是字符串，图表金额按币种统一位数（`Money.scaled`）。演示数据的一般社員角色有 `system:ai:use`（全员可用，能查到什么仍由业务权限决定）。测试 `AiAssistantApiTest`（替身模型，覆盖权限、结果内容、姓名代号、图表）。新增工具照此规则；**自由查询**（text-to-SQL，`SqlQueryTool` = `query_database`）：检索工具回答不了的条件・汇总・排名由 AI 写 SQL，只能读 `ai` schema 的视图（V15：已排除逻辑删除、编码/名称已关联、枚举小写、不含个人信息列，视图与列的 comment 就是给 AI 的说明，改视图时一起维护）；按用户的查看权限 `SET LOCAL ROLE pms_ai_r<n>`（位：1 取引先 / 2 社员 / 4 受注 / 8 请求・入金），没有权限的视图在数据库层面读不到；只读事务・5 秒超时・最多 100 行・只允许一条 SELECT（拒绝 `;`、`set_config`、`U&`）・执行后回滚；结果中的社员姓名按值换成代号（框架 `AiMaskedText`），执行的 SQL 用框架 `AiQuery` 显示在回答下方（`ChatResponse.queries`，不发给 AI）；新增业务表要让 AI 查询时，在新迁移中加视图并授予对应的 `pms_ai_*` 组角色。测试 `AiSqlApiTest`。**一览的 AI 条件**（`AiConditionFilter`）：取引先・社员・受注・请求书・入金一览的 AI 筛选带 `expression`（写法由 `GET /api/ai-conditions/{view}` 提供，前端 `useAiCondition`），表单项目表达不了的条件由 AI 写成该视图上的 SQL 条件式，存在 URL 的 `aiWhere`（说明 `aiLabel`）；一览接口（各 `XxxQuery.aiWhere`）以用户的权限、同样的只读角色执行 `select id from <view> where (...)` 后按 ID 过滤（需要 `system:ai:use`，最多 5000 件，条件式错误为 400 `error.aiConditionInvalid`）。测试 `AiConditionApiTest`。**自然语言筛选**（`SearchForm` 的 `aiSearch`：取引先・社员・受注・请求书・入金一览）和**粘贴填表**（`aiFill`：取引先、先方担当者、社员、受注、请求书、入金的表单；明细行、远程搜索的下拉框、日期以外的自定义控件不交给 AI）已接入。远程搜索的下拉框（顾客、营业担当、部署等）AI 不能直接设置，所以取引先・受注的关键字也能搜担当者（氏名・假名・编码）。口座、本人变更申请、自社情报的表单不接入（个人 / 口座信息）。**修改提案**（`AiAction`，第 3 阶段）：`update_partner`（状态・自社担当・締日支払条件・备注）、`create_partner`、`update_order`（状态・受注日・期间・部署・营业担当・件名・备注，明细不变）、`create_order`（含明细）、`register_payment`（含消込）、`update_employee_assignment`（部署・役职・退职日・备注，不含个人信息）、`request_invoice_issue`（提交确认申请）、`cancel_invoice`（理由必填）；承认・差し戻し・却下用框架的 `process_approval`。**`permission()` 是对应画面的编辑权限**（`partner:edit` / `order:edit` / `payment:edit` / `employee:edit` / `invoice:edit` / `invoice:issue`），没有权限的人既得不到提案，也不能直接调用执行接口（403）。规则：`propose` 只校验、解析编码、读取当前值并填 `version`，问题用英文 `IllegalArgumentException` 转告 AI；`execute` 重新读取当前数据、按参数构造完整的请求，用 `ActionSupport.validated` 做 Bean Validation（直接调 Service 不经过控制器的 `@Valid`）再交给业务 Service（业务检查、乐观锁、修改历史、通知照常）；标题和变更前后的值只给用户看（文案 `ai.action.*` / `ai.field.*`，三种语言）。不做：删除、口座、本人的个人信息变更。测试 `AiActionsApiTest`（各角色可用的提案、无权限 403、提案内容、确认后执行、乐观锁冲突、业务检查）。**报告草稿**（`AiReport`，第 4 阶段，作为后台任务生成 Markdown）：`pms.monthly` 月度经营报告（请求一览的按钮，对象月为筛选中的请求月、没有时为上个月；`invoice:view`，受注部分只在提交人有 `order:view` 时放进数据）、`pms.receivables` 売掛金・回收报告（売掛金画面，`invoice:view`）、`pms.staffing` 人员报告（社员一览，`employee:view`，只有人数）。数字全部由聚合 SQL 计算（AI 不计算），推移图把没有数据的月份也列为 0（否则 AI 会误以为缺数据），写作要求是英文；请求先的联系人、社员姓名等个人信息不放进数据。测试 `AiReportsApiTest`。

**前后端契约**：后台是接口类型的唯一来源。前端 `src/api/schema.d.ts` 由 OpenAPI 生成，`src/types/*.ts` 从 `Schemas` 取实体类型，并用 `AssertEqual` 检查 zod 表单、枚举与后台一致；`src/api/contract.ts` 检查框架约定的接口结构（登录、`SysUser`、`Role` 等）与本系统后台一致。约定：分页请求 `page`（从 1 开始）/`pageSize`/`sort=字段.asc|desc`，响应 `{list,total,page,pageSize}`；枚举在接口中小写、数据库中大写；权限码字符串（如 `customer:view`）前后端共用，后台在各系统的 `PermissionProvider` Bean 中声明（示例 `SamplePermissions.java`）。

**前端业务系统的接入方式**（参考 `apps/sample`）：`routes/__root.tsx` 用 `AppRoot`；`_layout.tsx` 用 `beforeLoad: requireAuth` 并渲染 `<AppShell menu={menu}/>`；必须提供 `/`、`/login`、`/set-password`（`SetPasswordPage`，不放在 `_layout` 下）、`/403`、`/jobs`（`JobsPage`）、`/notifications`（`NotificationsPage`）路由；`router.tsx` 调 `setUnauthorizedHandler`。菜单与面包屑都来自 `config/menu.ts`（`title` 是类型受限的 i18n key）。系统管理页面由框架提供（`@sorark/raku/system` 的 `UsersPage/RolesPage/AuditLogsPage` + `systemMenuItems`，单条数据的修改历史用 `ChangeHistory` 组件；`RolesPage` 可用 `extraColumns` / `rowActions` 追加列和行操作），文件上传用 `@sorark/raku/pro` 的 `FileUpload`（选择即上传，值为 `FileInfo[]`），业务系统只写薄路由；mock 模式下登录与系统管理接口由 `@sorark/raku/mocks` 的 `createSystemMocks` 模拟（注意：刷新页面会重置 mock 数据）。表单内可增删的明细行用 `SchemaForm` 的 `type: 'list'`（`itemFields`、`newItem`、`listLayout: 'table' | 'card'`，项目多时用 `itemGroups` 把次要项目放到行下方的附属行（可折叠），示例 sample 客户的联系人、pms 受注明细；后台用 `@ElementCollection` + `@OrderColumn` 整体替换或子表）。CRUD 用 `createCrudHooks('xxx', api)` 生成 Query hooks，页面组合 `SearchForm + DataTable + ModalForm`，筛选条件用路由 `validateSearch` 存在 URL 中。

**手机适配**：不另做手机版，框架控件自动适配（宽度 < 768px 用 `useIsMobile`，触摸屏用 `useCoarsePointer`，均在 `@sorark/raku/core`）：`DataTable` 变为卡片列表（列 `meta.mobile`：`'title'` 卡片标题、`'actions'` 底部操作区、`'hidden'` 手机上不显示；列很少时可传 `mobileLayout="table"`），`SearchForm` 只显示第一个文本框和「筛选」底部面板，`Dialog`/`ModalForm` 全屏，下拉框（`OptionSelect`）与日期在触摸屏上用系统原生控件（选项多、需要搜索时用 `OptionCombobox` / `type: 'combobox'`，各端都是弹出搜索列表）。页面自己写布局时用 Tailwind 的 `md:` 断点，不写死宽度。sample 的 `e2e/mobile.spec.ts`（Playwright `mobile` 项目）是手机回归测试。

**多语言（中/日/英）**：文案分框架层（`packages/framework/src/i18n/locales/`）和业务层（`apps/<系统>/src/i18n/locales/`），启动时合并。以 `zh-CN.ts` 为基准，`ja.ts`、`en.ts` 结构不一致会编译报错，`diffMessages` 单测还检查插值变量；业务文案的顶层 key 不能与框架重名。组件内 `useTranslation().t`，组件外用 `tr()`，zod 校验信息用 `zodMsg()`。后台错误信息也要三种语言都加（`messages.properties` 为英文，另有 `_zh_CN`、`_ja`）。

**数据库**：表结构只通过 Flyway 迁移修改（`backend/apps/<系统>/src/main/resources/db/migration/V<n>__说明.sql`），已提交的迁移不得修改。集成测试继承 `ApiTestSupport`（Testcontainers PostgreSQL 18 + 演示数据，每个测试回滚）。

## 后台技术约定（已定，不要更换）

后台语言与框架固定为 Java + Spring Boot（理由：Spring Security 成熟、Maven 供应链风险低、`BigDecimal` 精确金额计算、适合 ECS 常驻部署）。不引入 MyBatis、Lombok、MapStruct 等；需要新的第三方库时先问用户。

- **持久层分工**：增删改查用 Spring Data JPA；统计、报表、多表聚合等复杂查询用 Spring 的 `JdbcClient` 写原生 SQL，结果映射到 `record`。不混用其他持久层框架。
- **JPA 规则**：实体之间不建双向关联，跨表用 ID 引用（需要时再加单向 `@ManyToOne(fetch = LAZY)`）；接口只返回 DTO（`record`），不返回实体；`spring.jpa.open-in-view: false`（各系统 `application.yaml` 中设置）；`ddl-auto: validate`。
- **不用 Lombok**：DTO、查询结果、配置属性一律用 `record`；JPA 实体手写 getter 和业务方法（`update(...)` 等），不写 setter，不重写基于全部字段的 `equals/hashCode`。
- **金额（含外币）**：金额与币种成对出现——数据库 `numeric(15,2)` + `currency varchar(3)`（ISO 4217：JPY / USD / CNY…，单价、汇率等需要更多小数位时单独定义），Java `BigDecimal` + `java.util.Currency`（比较用 `compareTo`，舍入必须显式指定 `RoundingMode`；消费税等尾数处理是业务规则，在业务代码中写明）。接口 JSON 中金额是**字符串**（raku-core 的 `MoneyJacksonModule` 全局处理，OpenAPI 也标为 string，DTO 不用加注解），币种是代码字符串。**启用的币种由配置决定**：`raku.money.currencies`（第一个为默认，现为 `[JPY]`；扩展外币时追加即可，表结构与接口不变），只启用一种时前端不显示币种选择（`useMoneySettings().multiple`），请求中币种可省略；Service 用注入的 `Currencies.resolve(request.currency())` 取实际币种（省略取默认，未启用返回 400）。**小数位由币种决定**（JPY 0 位，USD / CNY 2 位）：Service 写入前 `Money.requireScale(amount, currency)`（超出返回 400 `error.amountScale`），响应 DTO 用 `Money.scaled(amount, currency)` 统一位数，请求校验 `@DecimalMin`、`@Digits(integer = 13, fraction = 2, message = "{validation.amount}")`。前端不对金额做加减乘除（合计、税额、汇率换算由后台计算）：`@sorark/raku/core` 的 `amountSchema` / `optionalAmountSchema` + `refineAmountScale('金额字段', '币种字段')` 校验，`SchemaForm` 用 `type: 'amount'`（`currency: (v) => v.currency` 显示币种、全角自动转半角），显示用 `<Amount value currency />` 或 `useLocale().formatAmount`，金额列 `meta.align: 'right'`，币种下拉 `currencyOptions(money.currencies, lang)` 并 `hidden: () => !money.multiple`；mock 用 `createSystemMocks({ currencies })`、`system.resolveCurrency`、`checkAmountScale` / `scaledAmount`。示例见 sample 客户的「信用额度」。
- **时间**：时刻用 `timestamptz` / `Instant`（接口中为 UTC 的 ISO 8601，如 `2026-11-30T12:05:39Z`，前端按浏览器时区显示，统一用 `@sorark/raku/core` 的 `formatDateTime`（`yyyy-MM-dd HH:mm:ss`），不各自写格式）；纯日期（如预算月份、入职日）用 `date` / `LocalDate`，接口中为 `yyyy-MM-dd`，不做时区换算。**业务时区为日本**（`raku.system.time-zone: Asia/Tokyo`，各系统 `application.yaml` 中设置）：按日期筛选或按日/月汇总时刻数据时，用 `RakuSystemProperties.zone()` 换算一天的起止（`date.atStartOfDay(zone)`），原生 SQL 用 `created_at at time zone :zone`，不要依赖服务器或数据库的时区。

**新增业务模块**的完整步骤见 `frontend/README.md`「新增一个 CRUD 页面」和根 `README.md`「后台结构」。

## 工作流程

- 不直接推送 main（lefthook pre-push 会拦截）。建分支 `feat/`、`fix/`、`chore/`、`docs/` + 说明，推送后用 `gh pr create` 提 PR，`gh pr checks --watch` 等 CI（`.github/workflows/ci.yml`，按路径分前端/后台，端到端测试按系统并行、只跑受影响的系统；后台改动时还会构建各系统的后台镜像并用生产配置启动、检查 `/actuator/health`（`image` 任务，并检查镜像里 `claude` 与 `mise.toml` 版本一致）；「CI 结果」汇总）。CI 失败先修复再继续。
- **合并规则**（用 `gh pr merge --squash`，合并后 `git switch main && git pull` 并删除本地分支；远端分支 GitHub 自动删除）：
  - 业务代码（`apps/<系统>/`）、框架（`framework/`）、文档、测试、`.claude/`：CI 通过后直接合并，事后告知用户。
  - CI 与工程配置（`.github/`、`mise.toml`、`lefthook.yml`、`pnpm-workspace.yaml`、根 `pom.xml`、`eslint.config.js`）、依赖升级、Flyway 迁移脚本：CI 通过后**等用户明确说「合并」再合并**。一个 PR 同时含两类改动时按后者处理。

## 项目 skill（`.claude/skills/`）

- `crud-module`：在业务系统中新增前后端完整的业务模块。
- `framework-change`：修改框架时的规则与检查清单；业务开发中发现框架缺能力时先用它判断是否该进框架。
- `web-design-guidelines`：界面可用性与无障碍审查（复制自 vercel-labs/agent-skills，见其 SOURCE.md）。

## 插件（`.claude/settings.json`，官方市场 `claude-plugins-official`）

- `typescript-lsp`、`jdtls-lsp`：语言服务器由 `mise install` 安装（`typescript-language-server`、`jdtls`）。
- `context7`：查询依赖库的最新文档。本项目依赖版本很新（Spring Boot 4、TanStack Table v9、zod 4、Vite 8 等），不确定 API 时先查，不要凭记忆。
- `frontend-design`：设计界面时只在框架的设计 token 范围内发挥（语义色、圆角、间距），不引入新字体、新颜色，业务页面优先组合 `@sorark/raku` 现有控件。
- `security-guidance`：编辑时的安全提示与结束时的改动审查。
- `superpowers`：开发方法（需求澄清、计划、TDD、系统化调试、完成前验证）。**与本文件冲突时以本文件为准**：分支收尾一律按上面的 PR 流程，不在本地合并到 main；不使用 shadcn 官方 skill，基础控件用 `pnpm --filter @sorark/raku ui:add` 添加。
- 提交信息遵循 Conventional Commits（cog 检查），用 scope 区分范围：`feat(framework): ...`、`fix(pms): ...`。提交时 lefthook 自动运行 ESLint、Prettier、Spotless。
- 部署：测试服务器见 `deploy/README.md`（Caddy + 后台镜像 + PostgreSQL，生产配置为 `application-prod.yaml`，必需环境变量缺失时启动失败）；将来上 AWS（CloudFront + S3、ECS Fargate、RDS PostgreSQL 18）。
