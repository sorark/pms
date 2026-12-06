# Raku · 前端

> 环境准备、前后端联调、框架与业务系统的边界见仓库根目录的 [README](../README.md)。

pnpm 工作区：`packages/framework` 是所有业务系统共用的前端框架 `@sorark/raku`，`apps/` 下是各个业务系统。React 19 + TypeScript + Vite，控件基于 shadcn/ui（Radix）+ Tailwind CSS v4 自建，源码归项目所有。

## 快速开始

```bash
# 首次：在仓库根目录执行 mise install && mise run setup
cd frontend
pnpm dev                 # 启动示例系统，使用 MSW 模拟数据，http://localhost:5173
pnpm dev:api             # 启动示例系统并连接本地 Spring Boot 后台（/api 代理到 :8080）
```

`pnpm dev` 默认开启 MSW mock，无需后台。演示账号（mock 与真实后台相同）：

| 账号         | 密码      | 权限                    |
| ------------ | --------- | ----------------------- |
| admin        | admin123  | 全部（`*`）             |
| viewer       | viewer123 | 只读（`customer:view`） |
| user1…user10 | viewer123 | 编辑或只读（示例用户）  |

> Node / pnpm 版本由根目录 `mise.toml` 统一管理。依赖版本只在 `pnpm-workspace.yaml` 的 `catalog` 中定义一次，各 `package.json` 用 `"catalog:"` 引用，保证框架和各系统版本一致。pnpm 默认只安装发布超过 1 天的版本，依赖的构建脚本需在 `allowBuilds` 中放行。TypeScript 暂停在 6.0，等 typescript-eslint 支持 7 后再升级。

## 常用脚本（在 `frontend/` 下执行）

| 命令                                  | 说明                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------- |
| `pnpm dev` / `pnpm dev:api`           | 启动示例系统（mock / 连接本地后台）                                    |
| `pnpm build`                          | 构建所有业务系统（关闭 mock，见各系统的 `.env.production`）            |
| `pnpm lint` / `pnpm typecheck`        | ESLint（含边界规则）/ 所有项目的 TypeScript 检查                       |
| `pnpm test`                           | 框架与所有业务系统的单元测试                                           |
| `pnpm test:e2e`                       | 示例系统端到端测试（首次需 `pnpm exec playwright install chromium`）   |
| `pnpm storybook`                      | 框架控件文档与调试（:6006）                                            |
| `pnpm --filter @sorark/raku ui:add x` | 向框架添加 shadcn 基础控件（自动把 `@/` 导入改写为相对路径）           |
| `pnpm --filter raku-sample <脚本>`    | 只对某个业务系统执行，如 `build:demo`（带 mock 的演示构建）、`api:gen` |

## 目录结构

```
frontend/
├─ pnpm-workspace.yaml          工作区 + 统一依赖版本（catalog）
├─ eslint.config.js             所有项目共用，含框架/业务系统边界规则
├─ tsconfig.base.json           所有项目共用的 TS 配置
├─ vite.shared.ts               所有项目共用的 Vite 设置
├─ packages/framework/          @sorark/raku
│  ├─ src/
│  │  ├─ ui/                    基础控件（shadcn）      → @sorark/raku/ui/<名称>
│  │  ├─ pro/                   业务控件                → @sorark/raku/pro
│  │  ├─ layout/                AppShell、菜单、语言切换 → @sorark/raku/layout
│  │  ├─ core/                  请求、登录态、增删改查、守卫、hooks → @sorark/raku/core
│  │  ├─ i18n/                  多语言初始化、框架文案  → @sorark/raku/i18n
│  │  ├─ pages/                 登录页、403/404、根布局 → @sorark/raku/pages
│  │  ├─ system/                用户/角色/操作日志/后台任务页面与接口 → @sorark/raku/system
│  │  ├─ mocks/                 登录与系统管理接口的 MSW 模拟 → @sorark/raku/mocks
│  │  ├─ testing/               测试辅助                → @sorark/raku/testing
│  │  └─ styles.css             设计 token、基础样式    → @sorark/raku/styles.css
│  ├─ .storybook/               控件文档
│  └─ scripts/ui-add.mjs
└─ apps/sample/                 示例系统（raku-sample）
   ├─ src/
   │  ├─ routes/                文件路由（自动生成 routeTree.gen.ts，勿手改）
   │  ├─ config/menu.ts         菜单 & 面包屑数据源
   │  ├─ services/              接口定义 + Query hooks
   │  ├─ types/                 实体类型、zod schema、与后台的契约检查
   │  ├─ api/                   后台 OpenAPI 生成的类型（schema.d.ts 勿手改）
   │  ├─ i18n/                  本系统文案（框架文案自动合并）
   │  ├─ mocks/                 MSW 模拟接口
   │  └─ styles.css             引入框架样式，可覆盖主题 token
   └─ e2e/                      Playwright 端到端测试
```

## 控件分层

1. **设计 token**：`packages/framework/src/styles.css` 中的 CSS 变量，控件只引用语义色（`primary`、`muted`、`destructive`、`success`、`warning`）。各业务系统在自己的 `src/styles.css` 中覆盖 token 即可定制主题（如换主色）。不可输入的输入项（disabled）背景为 `--input-disabled`。占位文字和下拉框 / 日期未选择时的提示为 `--placeholder`（`text-placeholder`，比 `muted-foreground` 浅；用 `ui:add` 重新添加控件后需把 `placeholder:text-muted-foreground` 改回 `text-placeholder`）。
2. **基础控件 `@sorark/raku/ui/*`**：shadcn 生成，之后视为自有代码。`Button` 已扩展 `loading` 属性。
3. **业务控件 `@sorark/raku/pro`**：

| 控件                                     | 用途                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DataTable`                              | 表格：客户端/服务端分页、排序、行选择、列显隐、加载/空态；手机上为卡片列表（列的 `meta.mobile` 控制）；列的 `meta.permission` 控制按权限显示                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `DataTableColumnHeader`                  | 可排序表头                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `SearchForm`                             | 列表筛选栏，配合路由 search params 使用；手机上只显示关键字，其他条件在底部面板；`aiSearch`（`{ context: '客户' }`）在上方显示「AI 筛选」：用一句话（如「已停止的重点客户」「上个月新建的」）设定筛选条件并查询（原有条件清空；后台未启用 AI 或没有权限时不显示；远程搜索的下拉框不交给 AI）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `SchemaForm`                             | 配置驱动表单（input/password/number/textarea/select/radio/checkbox/switch/date/自定义 render），zod 校验；必填项标签前显示红色 `*`（按 schema 自动推断，`required` 可覆盖），校验失败时标签不变红；可不填的 select / combobox 设 `emptyLabel: '-'` 后可以清空；字段多、做成独立页面时用 `section` 分组（相邻 section 相同的字段归为一组并显示标题，示例见 pms 社员的新建 / 编辑页面）；`normalize` 在离开输入框时整理输入值（平假名转片假名、全角转半角等，提交时的转换仍写在 zod 中）；`description` 可以是 `(values) => ReactNode`，随输入变化（如显示符合条件的人数）；独立页面的表单设 `confirmLeave`，有未保存的修改时离开页面前确认（保存成功后在 onSubmit 中跳转不会被拦截）；`aiFill`（`{ context: '客户信息' }`）显示「AI 填入」：粘贴邮件、签名等文字或附加图片 / PDF，AI 读取后填入各项目，用户确认后再提交（后台未启用 AI 或没有权限 `system:ai:use` 时不显示；密码、自定义 render、远程搜索的下拉框不填写） |
| `SectionTitle`                           | 分组标题（标题前有主题色竖线），SchemaForm 的 section 与详细页面的区块使用                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ModalForm` / `DrawerForm`               | 弹窗/抽屉表单：提交自动 loading，成功自动关闭，失败保持打开；手机上全屏，按钮固定在底部。`confirm` 开启确认画面（校验通过后只读显示内容，「确定」才提交，后台字段错误自动回到输入画面），默认不开启，按业务规格使用；`render` 自定义字段在确认画面的显示用字段的 `preview`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `ConfirmButton`                          | 二次确认，等待异步操作完成                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `PageContainer`                          | 页面标题、说明、操作区；`back="/一览路径"` 在标题前显示返回按钮（有浏览历史时返回上一页，保留筛选条件）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `StatusTag` / `EnumTag` / `mapToOptions` | 状态标签；一份 `StatusMap` 同时生成标签和下拉选项                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `Access` / `useAccess`                   | 按权限码显示/隐藏                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `DatePicker` / `DateRangePicker`         | 日期选择，值为 `yyyy-MM-dd` 字符串；触摸屏上用系统原生日期框                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `OptionSelect`                           | 单选下拉框：电脑上为自定义下拉框，触摸屏上为系统原生选择器（`SchemaForm`/`SearchForm` 的 select 已使用）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `OptionCombobox`                         | 可搜索的单选下拉框，用于选项多的场合（`SchemaForm`/`SearchForm` 的 `type: 'combobox'`）。`value` 提交、`label` 显示（如「编码 名称」）；按 value、label 文字、`keywords` 匹配，忽略大小写与全角半角，空格分隔多个关键字；默认最多显示 100 项（`maxVisible`），可传 `filter` 自定义匹配。远程搜索传 `remote`（`queryKey`、`search(keyword)`、回显用的 `resolve(value)`，输入停止 300ms 后查询）；选用户可直接用 `@sorark/raku/system` 的 `userRemoteOptions`（值为用户 ID，显示「账号 姓名」）。选项有编码时设 `code`（`{ value, code, label: 名称 }`），下拉框显示为「灰色 code + 名称」并对齐，纯文字场合用 `optionText(o)` 得到「Code：名称」，不要自己拼字符串                                                                                                                                                                                                                                                        |
| `Amount`                                 | 金额显示：千分位、按币种的小数位与符号（JPY 0 位）；`SchemaForm` 的 `amount` 字段类型用于输入                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `AmountInput`                            | 金额输入：离开后显示千位分隔符，编辑时为原始数字，值为不带分隔符的字符串（`SchemaForm` 的 `amount` 类型即此控件）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `Descriptions`                           | 详情描述列表                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `ChangeDiff`                             | 变更前后对比表（改动的行高亮，手机上上下排列），用于承认画面等                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `Upload`                                 | 拖拽/点击选择文件（只选择，不上传）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `FileUpload`                             | 选择后立即上传到 `/api/files`，显示进度，可下载、移除；值为 `FileInfo[]`（提交时通常只传 id）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

4. **业务专属组件**：放在各系统的 `src/components/`，基于框架组件组合。不要复制框架组件再修改；第二个系统也需要时，移入框架。

## 业务系统如何使用框架

| 位置                                   | 用法                                                                                                                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/i18n/index.ts`                    | `initI18n({ 'zh-CN': zhCN, ja, en })`：传入本系统文案，与框架文案合并                                                                                                     |
| `src/routes/__root.tsx`                | `component: () => <AppRoot />`、`notFoundComponent: NotFoundPage`                                                                                                         |
| `src/routes/login.tsx`                 | `...loginRouteOptions`，组件渲染 `<LoginPage title=... hint=... />`                                                                                                       |
| `src/routes/set-password.tsx`          | `...setPasswordRouteOptions`，组件渲染 `<SetPasswordPage title=... token={token} />`（设置密码链接，不需要登录，不放在 `_layout` 下）                                     |
| `src/routes/403.tsx`                   | `component: ForbiddenPage`                                                                                                                                                |
| `src/routes/_layout.tsx`               | `beforeLoad: requireAuth`，组件渲染 `<AppShell title=... menu={menu} />`                                                                                                  |
| `src/router.tsx`                       | `setUnauthorizedHandler(...)`：接口返回 401 时用路由跳转到登录页                                                                                                          |
| `src/styles.css`                       | `@import '@sorark/raku/styles.css'`，之后覆盖主题 token                                                                                                                   |
| `src/test/setup.ts`                    | `import '@sorark/raku/testing'`                                                                                                                                           |
| `src/routes/_layout/system/*.tsx`      | 薄路由：`component: UsersPage / RolesPage / AuditLogsPage`（`@sorark/raku/system`；`RolesPage` 可追加列 / 行操作）                                                        |
| `src/routes/_layout/jobs.tsx`          | 薄路由：`validateSearch: jobSearchSchema`、`component: JobsPage`（顶栏任务中心的「查看全部」）                                                                            |
| `src/routes/_layout/notifications.tsx` | 薄路由：`validateSearch: notificationSearchSchema`、`component: NotificationsPage`（顶栏通知的「查看全部」，手机上点铃铛直接打开）                                        |
| `src/config/menu.ts`                   | `{ title: 'system.menu.group', children: systemMenuItems }` 加入系统管理菜单                                                                                              |
| 使用承认时                             | 薄路由 `/approvals`（`ApprovalsPage`）、`/approvals/$id`（`<ApprovalDetailPage types={approvalTypes} />`）、`/requests`（`MyRequestsPage`），菜单加入 `approvalMenuItems` |
| `src/mocks/db.ts`                      | `createSystemMocks({ permissionGroups, roles, users })`（`@sorark/raku/mocks`），本系统接口用 `system.authorize(request, 'xxx:edit')`                                     |
| `src/api/contract.ts`                  | 用 `AssertEqual` 检查框架约定的登录结构与本系统后台一致                                                                                                                   |

## 校验错误的显示（含项目间检查）

| 错误                                                             | 显示位置                                                                                 | 写法                                                                                                              |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 单项检查（必填、长度、格式）                                     | 该项下                                                                                   | zod 字段规则                                                                                                      |
| 项目间检查，能归到某一项（日期范围、确认密码）                   | 要修改的那一项下（一般是后填的一项），信息写明两项的关系，如「结束日期不能早于开始日期」 | `.refine(fn, { ...zodMsg('key'), path: ['endDate'] })`；后台 `ApiException.badRequest(code).withField("endDate")` |
| 归不到某一项（「电话和邮箱至少填一项」「明细合计必须等于总额」） | 表单上方的红色提示框（`SchemaForm` 自动显示，滚动到可见位置，改正后消失）                | `.refine(fn, zodMsg('key'))` 不指定 path；后台 `ApiException` 不加 `withField`                                    |

- 后台返回的 400 / 409 / 422 业务错误显示在表单上方（关闭请求层弹出的同一提示）；权限、网络、乐观锁冲突仍由请求层统一提示。`fieldErrors` 中表单里没有（或隐藏中）的字段也显示在表单上方。
- zod 的整体 `refine` 在各项单独的检查都通过后才执行：先显示必填等错误，改正后再显示项目间的错误。
- 前后台都要检查（前端检查可被绕过），信息用同一个 key。示例见 sample 的「组件示例 → 表单控件」（发布日期与结束日期、联系电话与联系邮箱）。

## 后台任务（导出、导入等耗时处理）

后台在 `JobHandler` 中实现处理，业务接口调用 `JobService.submit` 后立即返回 `Job`（见根 README「后台任务」）。前端：

- 提交：`const exportJob = useSubmitJob(customersApi.export)`（`@sorark/raku/system`），`exportJob.mutate(filters)`。会提示「已开始在后台处理」，用户可以继续操作。
- 顶栏的任务中心（`AppShell` 自带）：显示处理中的件数和最近的任务（进度、下载结果、取消）。任务结束时弹出通知（完成时可直接下载），同时刷新页面上的数据（导入后列表自动更新）。
- 任务一览 `/jobs`：`JobsPage`；有 `system:job:view` 权限时可以查看所有人的任务（含定时任务）。
- mock：`system.submitJob(request, { type, title, durationMs, run: (lang) => ({ message, file }) })` 按经过的时间模拟进度，`run` 抛出 Error 时任务失败。示例见 sample 的 `mocks/jobs.ts`。

## 系统内通知（顶栏铃铛）

后台在业务处理中调用 `NotificationService.notify(用户ID, Notification.of(type, 参数...).link("/画面路径").withMail())`（见根 README「系统内通知」）。前端：

- 顶栏的铃铛（`AppShell` 自带）：未读件数（每 60 秒、回到画面时刷新）、最近 10 条；点击通知标为已读并打开链接（可带查询参数）；「全部标为已读」。手机上点铃铛直接打开 `/notifications`。
- 顶栏的 AI 助手（`AppShell` 自带，后台 raku-ai 启用了对话且有权限 `system:ai:use` 时显示）：右侧面板中提问，回答中的姓名代号显示为姓名、`[文字](/路径)` 为系统内链接（点击打开画面）；AI 提出的修改显示为「修改提案」卡片（变更前后的值），按「确认执行」后才执行，执行后刷新画面上的数据。当前用户有权限的菜单项（标题与路径）随问题一起发送，AI 据此回答「在哪里操作」。mock 用 `createSystemMocks({ aiChat, aiActions })`：`aiChat` 可返回 `proposals`，`aiActions` 按名称执行（返回结果信息或错误的 Response）；`screenGuideChat` 按画面名称给出链接（演示用），sample 的 `mocks/ai.ts` 是生成客户修改提案的示例。
- AI 回答中的统计图表（`[[chart:C1]]`）显示为横向条形图（数值旁显示准确数字，表格结构便于读屏），数字来自后台的 `charts`。mock 的 `aiChat` 可返回 `charts`（见 sample `mocks/ai.ts` 的「按等级统计」）。
- AI 报告草稿：`@sorark/raku/system` 的 `<AiReportButton report="customer.overview" params={...} />`（后台 `/api/ai/settings` 的 `report` 为 true 时显示），提交后台任务，完成时通知并下载 Markdown。mock 用 `createSystemMocks({ aiReports: { 'customer.overview': { permission, run: (params, lang) => markdown } } })`。
- 通知一览 `/notifications`：`NotificationsPage`（可只看未读、翻页）。
- 文字由后台按查看者的语言翻译（`messages*.properties` 的 `notification.<type>`），前端不用加文案。
- mock：`system.notify(request, userIds, { type, title: { 'zh-CN', ja, en }, link })`，与后台一样不通知操作人本人、已禁用的用户。示例见 sample 客户的「分享给同事」。

## 承认（申请 → 多级承认）

后台为每种申请实现 `ApprovalHandler`（见根 README「承认」）。前端：

- 页面（`@sorark/raku/system`）：`ApprovalsPage`（`/approvals`：承認待ち / 処理済み / 全部）、`MyRequestsPage`（`/requests`：自己的申请）、`ApprovalDetailPage`（`/approvals/$id`：申请内容、承认路线、处理记录；承认人「承认 / 退回 / 驳回」，申请人「撤回 / 修改并重新提交」，手机上按钮固定在底部）。URL 参数 `approvalSearchSchema`。
- 菜单 `approvalMenuItems`：「待我承认」显示件数（菜单项的 `badge` 是返回件数的 hook，每 60 秒、回到画面时刷新）。
- 各申请种类的显示用 `defineApprovalTypes({ 'customer.creditLimit': { Detail, Resubmit } })` 定义，传给 `ApprovalDetailPage types`：`Detail` 显示申请内容（变更前后用 `@sorark/raku/pro` 的 `ChangeDiff`，改动的行高亮），`Resubmit` 是差し戻し后修改再申请的表单（通常是 `ModalForm`）。没有定义时按字段列出 payload。
- 提交：业务系统自己的接口（如 `POST /api/credit-limit-requests`），成功后调用 `useInvalidateApprovals()` 刷新一览与件数。
- mock：`createSystemMocks({ approvalTypes: [{ type, name, route: () => [{ name, permission }], onApproved }] })`，提交接口中 `system.submitApproval(request, type, { summary, payload, snapshot, subjectKey })`，再申请 `system.resubmitApproval(request, id, version, {...})`。示例见 sample 的 `mocks/db.ts`、`components/credit-limit.tsx`。

## 新增一个 CRUD 页面

1. **类型与校验**：在 `src/types/xxx.ts` 定义实体类型（取自 `@/api` 的 `Schemas`）和 zod 表单 schema，并用 `AssertEqual` 检查与后台一致（参考 `types/customer.ts`）。
2. **接口**：在 `src/services/xxx.ts` 定义 api 对象，再用 `createCrudHooks('xxx', api)` 生成 `useList / useCreate / useUpdate / useRemove`。写操作成功后会自动提示，并让列表缓存失效。
3. **页面**：新建 `src/routes/_layout/xxx/index.tsx`，用 `validateSearch` 声明 URL 参数，组合 `SearchForm + DataTable + ModalForm`（直接复制 `customers/index.tsx` 改字段即可；其中新建时的 `confirm` 确认画面是示例，规格不要求时去掉）。
4. **菜单**：在 `src/config/menu.ts` 登记，可设置 `permission`。
5. **路由权限**：在路由上加 `beforeLoad: requirePermission('xxx:view')`。
6. **Mock**（可选）：在 `src/mocks/handlers.ts` 加接口。

## 多语言

支持简体中文、日本語、English。首次访问按浏览器语言自动选择（无匹配时用英文），用户在顶栏或登录页切换后会记住选择。

- **文案分两层**：框架通用文案（`common`、`table`、`validation`、`errors`、`layout`、`auth` 等）在 `packages/framework/src/i18n/locales/`；业务文案在各系统的 `src/i18n/locales/`，启动时合并。业务文案的顶层 key 不能与框架重名（有单元测试检查）。
- **基准与校验**：两层都以 `zh-CN.ts` 为基准，`ja.ts`、`en.ts` 必须结构一致，缺少或多出的 key 都会编译报错；`diffMessages`（`@sorark/raku/testing`）还会检查插值变量（`{{name}}`）是否一致。
- **组件内**：`const { t } = useTranslation()`，然后 `t('user.title')`，框架和本系统的 key 都有自动补全。
- **组件外**（请求层、toast、store）：`tr('common.saveSuccess')`，从 `@sorark/raku/i18n` 导入。
- **表单校验**：`z.string().min(2, zodMsg('validation.minLength', { count: 2 }))`。信息在校验时才翻译，schema 可以写在模块级；zod 内置的校验信息也会随语言切换。
- **日期和数字**：`useLocale()` 返回当前语言的 date-fns locale 和 `formatNumber`。
- **接口**：请求会带上 `Accept-Language`，后台据此返回对应语言的错误信息。
- **菜单**：`config/menu.ts` 的 `title` 填本系统的 i18n key（`menu.xxx`），类型会限制为已定义的 key。
- **新增语言**：在框架 `i18n/config.ts` 的 `LANGUAGES` 中加一项，框架和各系统都新建 `locales/<code>.ts`，再在框架 `i18n/setup.ts` 中注册 zod locale、`use-locale.ts` 中注册 date-fns locale。

## 接口约定

- 框架的请求层（`@sorark/raku/core` 的 `http`）统一处理：自动带 `Authorization: Bearer <token>`；错误自动 toast（可传 `showError: false` 关闭）；401 会清空登录态并跳转登录页，登录后回到原页面。
- 分页响应为 `{ list, total, page, pageSize }`；错误响应为 `{ message, code? }`。
- 接口地址通过 `VITE_API_BASE_URL` 配置，默认 `/api`。

## 环境变量（各业务系统的 `.env*`）

| 变量                   | 说明                                                         |
| ---------------------- | ------------------------------------------------------------ |
| `VITE_API_BASE_URL`    | 接口前缀，默认 `/api`                                        |
| `VITE_ENABLE_MOCK`     | 是否启用 MSW；`.env` 中为 true，`.env.production` 中为 false |
| `VITE_ROUTER_DEVTOOLS` | 开发时是否显示 TanStack Router 调试面板                      |
