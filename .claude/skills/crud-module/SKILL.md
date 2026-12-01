---
name: crud-module
description: 在某个业务系统（apps/<系统>）中新增一个前后端完整的业务模块（增删改查列表页）：Flyway 迁移、实体/仓库/服务/接口、权限码、集成测试、接口类型生成、前端类型/服务/页面/菜单/三语文案/mock/测试。用户要求“新增 xx 管理”“加一个 xx 模块/页面/接口”时使用。
---

# 新增业务模块（CRUD）

以 sample 系统的客户模块（customer）为模板，**照着模板文件写，不要凭记忆**。下文 `<app>` 是系统名（如 `pms`），`<module>` 是模块名单数小写（如 `project`），`<Module>` 是类名（如 `Project`），`<modules>` 是复数（接口路径、路由、query key，如 `projects`）。

| 层 | 模板文件 |
|---|---|
| 迁移 | `backend/apps/sample/src/main/resources/db/migration/V1__create_app_user.sql` |
| 实体 / 枚举 / 仓库 | `backend/apps/sample/src/main/java/com/sorark/sample/customer/{Customer,CustomerLevel,CustomerRepository}.java` |
| DTO / 服务 / 接口 | 同目录 `{CustomerDtos,CustomerService,CustomerController}.java` |
| 权限码 | `backend/apps/sample/src/main/java/com/sorark/sample/SamplePermissions.java`（`PermissionProvider`） |
| 集成测试 | `backend/apps/sample/src/test/java/com/sorark/sample/customer/CustomerApiTest.java` |
| 前端类型 / 服务 | `frontend/apps/sample/src/types/customer.ts`、`src/services/customers.ts` |
| 页面 | `frontend/apps/sample/src/routes/_layout/customers/index.tsx` |
| 菜单 / 文案 | `src/config/menu.ts`、`src/i18n/locales/{zh-CN,ja,en}.ts` |
| Mock / 测试 | `src/mocks/{db,handlers,messages}.ts`、`src/services/customers.test.ts`、`e2e/admin.spec.ts` |

## 0. 先确认

- 字段清单（名称、类型、必填、长度、枚举值）、列表的筛选项和可排序字段、权限码（默认 `<module>:view` / `<module>:edit`）、哪些角色拥有。需求不明确时先问用户，不要自行发明业务规则。
- 需要的东西框架里有没有：先看 `@sorark/raku/pro` 的导出（`frontend/packages/framework/src/pro/index.ts`）。确实缺通用能力时按 `framework-change` skill 改框架，**不要在业务系统里造通用组件**。
- 建分支：`git switch -c feat/<app>-<module>`。

## 1. 后台（`backend/apps/<app>/`，包 `com.sorark.<app>.<module>`）

1. **迁移**：新建 `src/main/resources/db/migration/V<下一个编号>__create_<表名>.sql`。已提交的迁移不能修改，改表结构只能加新迁移。约定：主键 `uuid default gen_random_uuid()`，时间 `timestamptz`，枚举列 `varchar(20)` + `check (... in ('大写值'))`，常用筛选/排序列加索引，外键加 `references`。
2. **枚举**：每个枚举一个类，照抄 `CustomerLevel`（数据库大写、JSON 小写，`@JsonValue` + `@JsonCreator`）。
3. **实体**：`@Entity` + `@Audited("<module>")`（记录字段级修改历史；密码、计数器等字段加 `@AuditIgnore`），`protected` 无参构造 + 业务构造，修改用 `update(...)` 方法而非 setter；加乐观锁 `@Version private long version;`（迁移中 `version bigint not null default 0`）；加逻辑删除 `@SoftDelete(strategy = SoftDeleteType.TIMESTAMP, columnName = "deleted_at")`（迁移中 `deleted_at timestamptz`，唯一约束写成 `create unique index ... where deleted_at is null`，不要用列上的 `unique`；`@ElementCollection` 表同样要加 `deleted_at`）；**继承 `AuditableEntity`**（raku-system，自动填写 `createdAt/createdBy/updatedAt/updatedBy`，实体里不要再写这些字段和 `@PrePersist`；迁移中加 `created_at timestamptz not null default now(), created_by uuid, updated_at timestamptz not null default now(), updated_by uuid`，操作人不加外键；演示数据要指定创建时间时用 `initCreatedAt`）。不用 Lombok，手写 getter；不建双向关联，引用其他实体用 ID 字段（如 `UUID projectId`）。金额字段 `BigDecimal` + `@Column(precision = 15, scale = 2)`，迁移中为 `numeric(15,2)`。
4. **仓库**：`JpaRepository<<Module>, UUID>` + `JpaSpecificationExecutor`，唯一性检查用 `existsBy...` / `existsBy...AndIdNot`。
5. **DTO**（`<Module>Dtos`）：`<Module>Response`（`static from(entity, UserNames.Lookup names)`，含 `long version` 以及 `createdAt`、`createdByName`、`updatedAt`、`updatedByName`，姓名两项 `@Schema(nullable = true)`）、`<Module>Request`（Bean Validation，含 `@Schema(nullable = true) Long version`——编辑时必填、新建时为空，`message = "{validation.required}"` 等框架 key，`normalized()` 做 trim）、`<Module>Query`（`page, pageSize, sort` + 筛选字段，枚举筛选用 `String`）。响应里非 null 的字段不要用包装类型的 null，框架会把它们标为 required 生成前端类型。**金额**照抄 sample 客户的「信用额度」：Request/Response 中为 `BigDecimal`（框架已全局序列化为字符串，不要加 `@JsonFormat`）并配套 `@Schema(nullable = true) Currency currency`（可省略）；Request 校验 `@DecimalMin`、`@Digits(integer = 13, fraction = 2, message = "{validation.amount}")`，Service 写入前 `var currency = currencies.resolve(r.currency())`（注入 raku-core 的 `Currencies`：省略取默认币种，未启用返回 400），再 `Money.requireScale(amount, currency)`，Response 用 `Money.scaled`。
6. **服务**：类上 `@Transactional(readOnly = true)`，写方法 `@Transactional`。分页/排序照抄 `CustomerService`：`Pageables.of(page, pageSize, sort, SORTABLE)`（raku-core，`SORTABLE` 为排序字段白名单）、`Specification.allOf`、非法枚举抛 `ApiException.badRequest("error.badRequest")`。注入 `UserNames` 取创建人 / 更新人姓名：列表 `var names = userNames.of(page.getContent())` 一次查出，单条用 `userNames.of(entity)`（照抄 `CustomerService.toResponse`）；`SORTABLE` 一般包含 `createdAt`、`updatedAt`。更新时先 `OptimisticLock.check(r.version(), entity.getVersion())`，修改后 `repository.flush()` 再返回（version 为新值）；删除 `delete(id, version)` 同样先 `OptimisticLock.check(version, entity.getVersion())`。找不到抛 `ApiException.notFound("error.<module>NotFound")`，冲突抛 `conflict(...)`。**错误属于某个输入项时加 `.withField("字段名")`**（如编码重复 `conflict("error.codeExists").withField("code")`、引用的数据不存在 `badRequest("error.<被引用模块>NotFound").withField("<被引用>Id")`；引用的数据用 `existsById` / `findAllById` 检查，逻辑删除的自动视为不存在），前端表单会显示在该字段下；mock 用 `mockError(request, msg, status, '字段名')`。返回 `PageResult.of(page, <Module>Response::from)`。统计、汇总、多表报表不要用 JPQL 硬拼，改用注入的 `JdbcClient` 写原生 SQL（命名参数 `:name`，禁止字符串拼接用户输入；**原生 SQL 不会自动排除逻辑删除的数据，每张表都要加 `deleted_at is null`**），结果映射到 `record`；这类查询放在 `<Module>QueryService` / `<Module>ReportRepository` 中，与 JPA 仓库分开。
7. **接口**：`@RequestMapping("/api/<modules>")`，列表参数 `@ParameterObject`，新建返回 201、删除返回 204（删除接口 `@RequestParam long version`），每个方法都加 `@PreAuthorize("hasAuthority('<module>:view|edit')")`；写操作加 `@AuditLog(value = "<module>.create|update|delete", target = "<module>")`。
8. **权限码**：在本系统的 `PermissionProvider`（如 `SamplePermissions`）加常量和一个 `PermissionGroup`，权限分组名加到三个 messages 文件（`permission.<module>`）。不需要写死角色：管理员在「角色管理」页面给角色勾选。演示数据中的角色在 `config/DemoDataInitializer` 里授予。
9. **错误文案**：`src/main/resources/messages.properties`（英文）、`messages_zh_CN.properties`、`messages_ja.properties` 三个文件都加新的 `error.*` key。
10. **集成测试**：`src/test/java/.../<module>/<Module>ApiTest.java` 继承 `ApiTestSupport`，至少覆盖：分页+筛选+排序、增改删完整流程、校验失败 400（含 `fieldErrors`）、无权限 403、未登录 401、找不到 404、冲突 409（如有唯一约束）、用旧 version 更新或删除返回 409 `error.optimisticLock`、删除后查询返回 404 且唯一值（如编码、邮箱）可以再次使用。需要演示数据时加到系统的 `config/DemoDataInitializer`。
11. 运行：`cd backend && ./mvnw spotless:apply && ./mvnw -pl apps/<app> -am test -Dtest='<Module>ApiTest' -Dsurefire.failIfNoSpecifiedTests=false`。

## 2. 生成前端接口类型

启动该系统后台：`cd backend && ./mvnw -pl apps/<app> -am spring-boot:run`（后台运行），待 `http://localhost:8080/v3/api-docs` 可访问后执行 `pnpm --dir frontend --filter raku-<app> api:gen`，完成后停止后台。`src/api/schema.d.ts` 只能这样生成，不要手改。

## 3. 前端（`frontend/apps/<app>/src/`）

1. **类型** `types/<module>.ts`：枚举常量 `as const`；实体类型取 `Schemas['<Module>Response']`；zod 表单 schema 含 `version: z.number().nullable().optional()`，编辑时 defaultValues 带上 `version`；规则必须与后台 Bean Validation **逐条一致**（必填、长度、格式、取值范围；改一边必须同时改另一边），错误信息用 `zodMsg('validation.xxx', ...)`。后台校验失败返回的 `fieldErrors` 会由框架自动显示在对应字段下（字段名需与 DTO 一致），无需额外处理；项目间检查（日期范围等）用 `.refine(fn, { ...zodMsg('key'), path: ['后填的字段'] })` 显示在该项下，归不到某一项的（「至少填一项」）不指定 path，显示在表单上方，后台同样检查（`withField` 或不加）；唯一性、引用存在等业务规则只在后台校验。用 `AssertEqual` 检查枚举、表单类型与 `Schemas['<Module>Request']` 一致；定义 `<Module>Query`。
2. **服务** `services/<modules>.ts`：`<modules>Api`（list/detail/create/update/remove，路径不带 `/api` 前缀；`remove: (id, version) => http.delete(url, { searchParams: { version } })`，页面里 `remove.mutateAsync(row.original)`）+ `createCrudHooks('<modules>', <modules>Api)`。
3. **页面** `routes/_layout/<modules>/index.tsx`：复制 customers 页面改字段（列表保留「最后更新」列：`<UpdatedInfo at={row.original.updatedAt} by={row.original.updatedByName} />`）。`validateSearch` 声明 URL 参数（都 `.optional().catch(undefined)`），`beforeLoad: requirePermission('<module>:view')`，编辑按钮包在 `<Access permission="<module>:edit">` 里，操作列加 `meta.permission`（列出其中各按钮需要的权限，只读用户不显示操作列），`selectable={can('<module>:edit')}`（`useAccess`，只读用户不显示多选框）；需要时加「修改历史」按钮（`<Access permission={SYSTEM_PERMISSIONS.auditView}>` + `ChangeHistory`，参考 customers 页面）。需要附件时用 `FileUpload`，业务表存文件 ID 列表。枚举显示用 `StatusMap` + `EnumTag`，下拉选项用 `mapToOptions`。日期格式化用 date-fns，金额/数字用 `useLocale().formatNumber`。金额在类型里是 `string`：zod 用 `amountSchema()` / `optionalAmountSchema()`，对象上 `.superRefine(refineAmountScale('金额字段', '币种字段'))`；币种字段 `hidden: () => !money.multiple`（`useMoneySettings()`，只启用一种币种时不让用户选择），金额字段 `type: 'amount', currency: (v) => v.currency ?? money.defaultCurrency`；列表用 `<Amount value currency />` 且列 `meta.align: 'right'`；mock 用 `checkAmountScale` / `scaledAmount`。不要 `Number()` 后再做加减乘除，合计等计算交给后台。手机适配由框架完成，不另写手机页面：列表在手机上自动变为卡片，次要列（创建时间、ID 等）加 `meta: { mobile: 'hidden' }`，标题列不是第一列时给它加 `mobile: 'title'`；自己写的布局用 `md:` 断点，不写死宽度。
4. **菜单** `config/menu.ts`：加一项，`title: 'menu.<modules>'`，`permission: '<module>:view'`。
5. **文案** `i18n/locales/zh-CN.ts` 先写（基准），再写 `ja.ts`、`en.ts`，结构必须完全一致：`menu.<modules>` + 模块顶层 key `<module>`（title、description、create、edit、deleteConfirm、fields、枚举标签……）。顶层 key 不能与框架重名（common、table、validation、errors、layout、auth、date、upload）。日语用です/ます体的界面用语，英语用 sentence case。
6. **Mock**：`mocks/db.ts` 加种子数据，`mocks/handlers.ts` 照 customers 加 list/detail/create/update/delete，用 `system.authorize(request, '<module>:edit')` 校验登录与权限（401/403），用 `mockError` 返回 404/409，种子数据用 `...seeded(createdAt)`、新建用 `...system.created(request)`、更新用 `...system.touched(request)` 填写创建 / 更新信息，更新前用 `checkVersion(request, current, body)` 校验版本并在更新后把 version 加 1，删除前用 `checkVersion(request, current, versionParam(request))`，写操作成功后调用 `system.audit(request, { action, targetType, targetId, before, after })`（使 mock 模式下操作日志和修改历史也有数据），新错误加到 `mocks/messages.ts` 三种语言；新权限码加到 `mocks/db.ts` 的 `createSystemMocks({ permissionGroups })`，并按需授予演示角色。mock 行为要与真实后台一致（筛选、排序、错误码）。
7. **测试**：`services/<modules>.test.ts`（MSW 下的接口调用）；重要流程在 `e2e/` 加用例。

## 4. 验证与提交

```bash
cd frontend && pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e
cd backend && ./mvnw spotless:check test
```

再用真实后台手动走一遍（后台 `./mvnw -pl apps/<app> -am spring-boot:run`，前端 `pnpm --dir frontend --filter raku-<app> dev:api`），确认列表、筛选、排序、分页、新建、编辑、删除、权限、三种语言切换都正常。

提交：`feat(<app>): 新增<模块中文名>管理`，按 CLAUDE.md 的工作流程提 PR、等 CI、合并。
