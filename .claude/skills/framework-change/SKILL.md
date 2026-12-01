---
name: framework-change
description: 修改 raku 框架（frontend/packages/framework 或 backend/framework/*）时的规则与检查清单：判断是否该进框架、放在哪一层、如何暴露公开入口、多语言、可扩展性、在 sample 中验证、全量测试、破坏性改动处理。新增或修改框架控件、hooks、请求层、布局、多语言、后台自动配置/安全/错误处理时使用；业务开发中发现“框架缺能力”时也先用它判断。
---

# 修改 raku 框架

框架将来会拆到独立仓库 `sorark/raku` 并发布版本包，被多个业务系统按版本引用。**框架里的每一行代码都要能脱离任何业务系统独立存在。**

## 1. 该不该进框架

进框架：与具体业务无关、两个以上系统会用到（或明显会用到）的能力，例如通用控件、表格/表单能力、请求与登录态、布局、权限、多语言、错误处理、审计、文件上传。

不进框架（放 `apps/<系统>/src/components/` 或后台系统包内）：
- 含业务概念的：项目、预算、费用、员工、客户、审批流规则……即使只是一个字段名、一条文案、一个权限码也不行。
- 只有一个系统用、且看不出通用性的。先放业务系统，第二个系统需要时再移入框架。

业务系统需要定制框架行为时，优先给框架加**扩展点**（组件属性/插槽/render 函数、主题 token、`raku.*` 配置项、`@ConditionalOnMissingBean` 可覆盖的 Bean），而不是在框架里写业务分支。

## 2. 放在哪里

前端 `frontend/packages/framework/src/`：

| 目录 | 内容 | 公开入口 |
|---|---|---|
| `ui/` | shadcn 基础控件（用 `pnpm --filter @sorark/raku ui:add <名>` 添加） | `@sorark/raku/ui/<名>` |
| `pro/` | 业务控件（DataTable、SchemaForm…） | `@sorark/raku/pro` |
| `layout/` | AppShell、菜单 | `@sorark/raku/layout` |
| `core/` | 请求、登录态、CRUD hooks、守卫、stores、hooks、类型 | `@sorark/raku/core` |
| `i18n/` | 多语言初始化、框架文案 | `@sorark/raku/i18n` |
| `pages/` | 登录、403/404、根布局 | `@sorark/raku/pages` |
| `system/` | 用户/角色/操作日志/后台任务页面、接口、菜单 | `@sorark/raku/system` |
| `mocks/` | 框架接口的 MSW 模拟（`createSystemMocks`） | `@sorark/raku/mocks` |
| `testing/` | 测试辅助 | `@sorark/raku/testing` |

后台：`raku-core`（`com.sorark.raku.core`：错误、分页、多语言、OpenAPI）、`raku-security`（`com.sorark.raku.security`：JWT、401/403）、`raku-system`（`com.sorark.raku.system`：登录、用户、角色权限、操作日志、文件、后台任务、邮件）。新的大块能力（如审计、文件存储）可以新建模块 `backend/framework/raku-<能力>`，在根 `pom.xml` 的 `<modules>` 与 `dependencyManagement` 中登记。

## 3. 编写规则

前端：
- 框架内部用**相对路径**导入；不能导入 `@/`、`apps/` 或任何业务系统代码（ESLint 会报错）。
- 新导出加到对应目录的 `index.ts`；新增公开入口要改 `package.json` 的 `exports`（不在 `exports` 里的路径业务系统无法导入），并同步 CLAUDE.md 和 `frontend/README.md` 中的入口列表。
- 用户可见文字一律走 i18n：加到 `src/i18n/locales/zh-CN.ts`（基准），再加 `ja.ts`、`en.ts`，结构一致。组件内 `useTranslation`，组件外 `tr()`。文案通用，不出现业务词汇。
- 只用设计 token 的语义色（`primary`、`muted`、`destructive`、`success`、`warning`），不写死颜色，保证业务系统换主题生效。
- 共享状态的库（react、react-query、router、i18next、zustand、sonner）要保持单例，新增此类依赖时加到 `frontend/vite.shared.ts` 的 dedupe 列表，并作为 peer/catalog 依赖。
- 新依赖版本写在 `pnpm-workspace.yaml` 的 `catalog`，package.json 用 `"catalog:"`。

后台：
- Bean 都用 `@ConditionalOnMissingBean`（或 `@ConditionalOnProperty`），让业务系统能覆盖或关闭；在 `*AutoConfiguration` 中注册，并登记到 `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`。
- 配置项用 `raku.<能力>.*` 前缀的 `@ConfigurationProperties` record，带默认值和 Javadoc。
- 错误/校验文案加到 `raku-core/src/main/resources/raku/messages{,_zh_CN,_ja}.properties`（英文为默认）；业务系统可用同名 key 覆盖。
- 涉及表结构时：框架的表都放在 PostgreSQL 的 `sys` schema，实体写 `@Table(schema = "sys", ...)`；迁移放在 `raku-system` 的 `src/main/resources/db/raku-system/V<n>__说明.sql`，由框架独立的 Flyway 在业务迁移之前执行（版本号与业务系统互不影响）。新的框架模块也用 sys schema 并追加到这里的迁移序列。已提交的迁移不得修改。
- 框架接口改动时同步更新 `@sorark/raku/mocks` 中的模拟，并让业务系统的 `src/api/contract.ts` 核对类型。
- 框架的错误/权限文案：各模块自带 `raku/<模块>-messages*.properties`（raku-core 自动加载 classpath 中的 `raku/*messages`）。

## 4. 验证

1. **在 sample 中用起来**：新能力必须在 `apps/sample`（前后端）里有实际用法，这既是示例也是回归测试。框架拆仓后 sample 跟随框架走，pms 不跟。
2. **测试**：前端控件/逻辑在框架内写 vitest（`*.test.tsx`），`pro/` 控件补 Storybook story；后台用 sample 的集成测试覆盖。
3. **全量检查**（框架改动影响所有系统）：
   ```bash
   mise run lint && mise run test && mise run test:e2e
   ```
4. **破坏性改动**（改名、删导出、改属性/配置项含义）：同一个 PR 里把所有业务系统一起改好；在 PR 说明里写清迁移方式。能加新属性兼容旧用法时优先兼容。

## 5. 提交

- scope 用 `framework`：`feat(framework): DataTable 支持行展开`。
- 框架改动与业务改动尽量分成不同提交（同一 PR 可以），方便将来用 git filter-repo 拆仓时历史清晰。
- 更新受影响的文档：`frontend/README.md`（控件表、用法）、根 `README.md`（后台结构、约定）、`CLAUDE.md`（架构要点）。
