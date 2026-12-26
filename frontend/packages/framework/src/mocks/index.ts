/**
 * 框架接口的 MSW 模拟（登录、系统管理）。业务系统在自己的 mocks/handlers.ts 中：
 *
 * const system = createSystemMocks({ permissionGroups, roles, users })
 * export const handlers = [...system.handlers, ...本系统接口]
 *
 * 本系统接口里用 system.authorize(request, 'xxx:edit') 校验登录与权限。
 */
import { delay, http, HttpResponse } from 'msw'
import type { AuditFields } from '../core/types/api'
import type { CurrentUser } from '../core/types/auth'
import type { FileInfo } from '../core/files'
import { amountScale, currencyDigits } from '../core/money'
import type { AiChatRequest, AiChatResponse, AiFormFillRequest } from '../core/ai'
import { createApprovalMocks, type MockApprovalType } from './approvals'
import type {
  AppNotification,
  AssignedRole,
  AuditChange,
  AuditLog,
  FieldChange,
  Job,
  JobStatus,
  PasswordLinkPurpose,
  PermissionGroup,
  Role,
  SysUser,
} from '../system/types'

export type Lang = 'zh-CN' | 'ja' | 'en'
export type Localized = Record<Lang, string>

export interface MockPermissionGroup {
  code: string
  label: Localized
  /** 分类（角色管理画面的小标题，与菜单组对应）。同一分类的组要连续排列 */
  section?: Localized
  permissions: { code: string; label: Localized }[]
}

export interface SystemMockOptions {
  /** 业务系统的权限码（框架的 system:* 权限自动包含） */
  permissionGroups?: MockPermissionGroup[]
  /** 除内置超级管理员 admin 外的角色 */
  roles?: { code: string; name: string; description?: string; permissions: string[] }[]
  /** 账号（admin 已内置，密码 admin123）。password 为 null 时为未设置密码（需要设置密码链接） */
  users?: { username: string; password: string | null; name: string; roles: string[] }[]
  /** 启用的币种（与后台 raku.money.currencies 一致），第一个为默认；默认不限制 */
  currencies?: string[]
  /**
   * 选择用户的下拉框选项需要的权限码（与后台 raku.system.user-options-permission 一致），
   * 默认 system:user:view；空字符串为登录即可
   */
  userOptionsPermission?: string
  /** 接口前缀，默认匹配任意域名下的 /api（MSW 路径写法：星号加 /api） */
  apiBase?: string
  /** 申请种类（与后台的 ApprovalHandler 对应）；提交接口中调用 system.submitApproval */
  approvalTypes?: MockApprovalType[]
  /**
   * 自动分配的角色（与后台 RoleSource 对应）：返回该用户由规则带来的角色。
   * 内置角色（admin）与不存在的角色被忽略
   */
  roleSource?: (userId: string) => { roleCode: string; source: string }[]
  /**
   * AI 填表（与后台 raku-ai 对应）：返回读取到的值（项目名 → 值）。设置后 AI 功能为可用；
   * 不设置时与后台的默认（raku.ai.enabled=false）一致，不显示 AI 按钮。
   * 没有真实的 AI，可用 labelValueFormFill（按「项目名：值」读取）演示
   */
  aiFormFill?: (
    request: AiFormFillRequest,
    file?: File,
  ) => Record<string, unknown> | Promise<Record<string, unknown>>
  /**
   * AI 读取多行（与后台 /api/ai/form-fill/rows 对应，SchemaForm list 类型的 aiRows）：返回读取到的行（项目名 → 值）。
   * 设置了 aiFormFill 时才可用。没有真实的 AI，可用 tableFormFillRows（读取以制表符 / 逗号分隔、首行为项目名的表）演示
   */
  aiFormFillRows?: (
    request: AiFormFillRequest,
    file?: File,
  ) => Record<string, unknown>[] | Promise<Record<string, unknown>[]>
  /**
   * AI 对话（与后台 raku-ai 的 /api/ai/chat 对应）：返回回答（纯文字，链接为 [文字](/路径)）。设置后显示顶栏的 AI 助手。
   * 没有真实的 AI，可用 screenGuideChat（按画面名称给出链接）演示
   */
  aiChat?: (request: AiChatRequest, lang: Lang) => MockChatAnswer | Promise<MockChatAnswer>
  /**
   * AI 的修改提案的执行（与后台 AiAction 对应，POST /api/ai/actions/{name}）：返回结果信息，
   * 或错误的 Response（权限、乐观锁等用 authorize / checkVersion）
   */
  aiActions?: Record<
    string,
    (
      params: Record<string, unknown>,
      request: Request,
    ) => MockActionResult | Promise<MockActionResult>
  >
  /**
   * AI 筛选（与后台 /api/ai/search 对应）：返回读取到的条件（项目名 → 值）。设置后 SearchForm 显示「AI 筛选」。
   * 没有真实的 AI，可用 optionLabelSearch（按选项名称读取）演示。
   * 需要返回条件式（请求中有 expression 时）或没能转换的部分时，返回 MockSearchResult
   */
  aiSearch?: (
    request: AiFormFillRequest,
  ) =>
    Record<string, unknown> | MockSearchResult | Promise<Record<string, unknown> | MockSearchResult>
  /**
   * AI 报告草稿（与后台 AiReport 对应，POST /api/ai/reports/{type}）：报告种类 → 生成 Markdown。
   * 作为模拟的后台任务执行，结果为 .md 文件。设置后 AiReportButton 显示
   */
  aiReports?: Record<string, MockAiReport>
  /** 使用 AI 需要的权限码（与后台 raku.ai.permission 一致），默认 system:ai:use；空字符串为登录即可 */
  aiPermission?: string
}

/** mock 的 AI 报告 */
export interface MockAiReport {
  /** 需要的权限码（与后台 AiReport.permission 一致） */
  permission?: string
  /** 文件名（不含扩展名），默认「种类-日期」 */
  fileName?: (params: Record<string, unknown>) => string
  /** 生成 Markdown（参数为请求的 params 与提交时的语言） */
  run: (params: Record<string, unknown>, lang: Lang) => string | Promise<string>
}

/** mock 的 AI 回答：只有文字时可以直接返回字符串 */
export type MockChatAnswer =
  | string
  | (Omit<AiChatResponse, 'names' | 'proposals' | 'charts' | 'queries'> &
      Partial<Pick<AiChatResponse, 'names' | 'proposals' | 'charts' | 'queries'>>)
type MockActionResult = string | Response

/** AI 筛选的模拟结果：条件（项目名 → 值）、条件式、没能转换的部分 */
export interface MockSearchResult {
  values: Record<string, unknown>
  expression?: { label: string; value: string }
  unmatched?: string
}

const isSearchResult = (r: Record<string, unknown> | MockSearchResult): r is MockSearchResult =>
  typeof r.values === 'object' && r.values !== null && !Array.isArray(r.values)

export type {
  MockApprovalRef,
  MockApprovalStep,
  MockApprovalSubmit,
  MockApprovalType,
} from './approvals'
export { labelValueFormFill, optionLabelSearch, screenGuideChat, tableFormFillRows } from './ai'

const view: Localized = { 'zh-CN': '查看', ja: '閲覧', en: 'View' }
const edit: Localized = { 'zh-CN': '编辑', ja: '編集', en: 'Edit' }
const group = (code: string, label: Localized): MockPermissionGroup => ({
  code,
  label,
  permissions: [
    { code: `${code}:view`, label: view },
    { code: `${code}:edit`, label: edit },
  ],
})
const SYSTEM_SECTION: Localized = {
  'zh-CN': '系统管理',
  ja: 'システム管理',
  en: 'System administration',
}
const SYSTEM_GROUPS: MockPermissionGroup[] = [
  group('system:user', { 'zh-CN': '用户管理', ja: 'ユーザー管理', en: 'Users' }),
  group('system:role', { 'zh-CN': '角色管理', ja: 'ロール管理', en: 'Roles' }),
  {
    code: 'system:audit',
    label: { 'zh-CN': '操作日志', ja: '操作ログ', en: 'Audit logs' },
    permissions: [{ code: 'system:audit:view', label: view }],
  },
  {
    code: 'system:approval',
    label: { 'zh-CN': '申请与承认', ja: '申請・承認', en: 'Approvals' },
    permissions: [{ code: 'system:approval:view', label: view }],
  },
]

const AI_GROUP: MockPermissionGroup = {
  code: 'system:ai',
  label: { 'zh-CN': 'AI', ja: 'AI', en: 'AI' },
  permissions: [{ code: 'system:ai:use', label: { 'zh-CN': '使用', ja: '利用', en: 'Use' } }],
}

const MESSAGES = {
  aiReportTitle: { 'zh-CN': 'AI 报告草稿', ja: 'AI レポート下書き', en: 'AI report draft' },
  aiReportDone: {
    'zh-CN': '已生成报告草稿，请确认、修改后再使用',
    ja: 'レポートの下書きを作成しました。確認・修正してから使用してください',
    en: 'Report draft created. Check and edit it before use',
  },
  aiUnavailable: {
    'zh-CN': 'AI 功能不可用',
    ja: 'AI 機能は利用できません',
    en: 'AI features are not available',
  },
  aiFormFillEmpty: {
    'zh-CN': '请粘贴文字或附加文件',
    ja: 'テキストを貼り付けるか、ファイルを添付してください',
    en: 'Paste text or attach a file',
  },
  aiSearchEmpty: {
    'zh-CN': '请输入要查找的内容',
    ja: '探したい内容を入力してください',
    en: 'Describe what you are looking for',
  },
  aiChatLastNotUser: {
    'zh-CN': '最后一条消息必须是用户的提问',
    ja: '最後のメッセージはユーザーの質問である必要があります',
    en: 'The last message must be from the user',
  },
  sessionExpired: {
    'zh-CN': '登录已过期，请重新登录',
    ja: 'セッションの有効期限が切れました。再度ログインしてください',
    en: 'Your session has expired. Please sign in again',
  },
  forbidden: { 'zh-CN': '无权限', ja: '権限がありません', en: 'Permission denied' },
  badCredentials: {
    'zh-CN': '用户名或密码错误',
    ja: 'ユーザー名またはパスワードが正しくありません',
    en: 'Incorrect username or password',
  },
  accountDisabled: {
    'zh-CN': '该用户已被禁用',
    ja: 'このユーザーは無効化されています',
    en: 'This user has been disabled',
  },
  oldPasswordIncorrect: {
    'zh-CN': '当前密码不正确',
    ja: '現在のパスワードが正しくありません',
    en: 'Current password is incorrect',
  },
  notFound: { 'zh-CN': '数据不存在', ja: 'データが存在しません', en: 'Not found' },
  jobNotCancellable: {
    'zh-CN': '任务已经结束',
    ja: 'ジョブはすでに終了しています',
    en: 'The job has already finished',
  },
  jobFailed: {
    'zh-CN': '处理中发生错误，请联系管理员',
    ja: '処理中にエラーが発生しました。管理者に連絡してください',
    en: 'An error occurred during processing. Please contact the administrator.',
  },
  userEmailMissing: {
    'zh-CN': '该用户没有登记邮箱',
    ja: 'このユーザーはメールアドレスが登録されていません',
    en: 'This user has no email address',
  },
  passwordLinkInvalid: {
    'zh-CN': '链接无效。请联系管理员重新发送',
    ja: 'リンクが無効です。管理者に再発行を依頼してください',
    en: 'This link is invalid. Ask your administrator to send a new one',
  },
  passwordLinkUsed: {
    'zh-CN': '该链接已被使用。如果不是你本人使用的，请联系管理员',
    ja: 'このリンクはすでに使用されています。ご自身で使用していない場合は管理者に連絡してください',
    en: 'This link has already been used. If it was not you, contact your administrator',
  },
  passwordLinkExpired: {
    'zh-CN': '链接已过期。请联系管理员重新发送',
    ja: 'リンクの有効期限が切れています。管理者に再発行を依頼してください',
    en: 'This link has expired. Ask your administrator to send a new one',
  },
  passwordTooShort: {
    'zh-CN': '密码至少 8 位',
    ja: 'パスワードは 8 文字以上にしてください',
    en: 'Password must be at least 8 characters',
  },
  usernameExists: {
    'zh-CN': '用户名已存在',
    ja: 'このユーザー名は既に使用されています',
    en: 'Username already exists',
  },
  roleCodeExists: {
    'zh-CN': '角色编码已存在',
    ja: 'このロールコードは既に使用されています',
    en: 'Role code already exists',
  },
  roleInUseBySource: {
    'zh-CN': '该角色正在被自动分配规则使用，请先修改规则',
    ja: 'このロールは自動割り当てのルールで使用されています。先にルールを変更してください',
    en: 'This role is used by automatic role assignment rules. Change the rules first',
  },
  roleBuiltIn: {
    'zh-CN': '内置角色不能删除',
    ja: '組み込みロールは削除できません',
    en: 'Built-in roles cannot be deleted',
  },
  fileTypeNotAllowed: {
    'zh-CN': '不允许上传此类型的文件',
    ja: 'この種類のファイルはアップロードできません',
    en: 'This file type is not allowed',
  },
  optimisticLock: {
    'zh-CN': '该数据已被他人修改，你的修改未保存。请重新打开后再编辑',
    ja: 'このデータは他のユーザーによって変更されています。変更は保存されていません。開き直してから編集してください',
    en: 'This data has been changed by someone else. Your changes were not saved; please reopen it and try again',
  },
  cannotDeleteSelf: {
    'zh-CN': '不能删除自己',
    ja: '自分自身は削除できません',
    en: 'You cannot delete yourself',
  },
} satisfies Record<string, Localized>
export type MockMessageKey = keyof typeof MESSAGES

export function langOf(request: Request): Lang {
  const lang = request.headers.get('Accept-Language') ?? ''
  return lang.startsWith('zh') ? 'zh-CN' : lang.startsWith('ja') ? 'ja' : 'en'
}

/**
 * 本地化的错误响应。field：错误所属的输入项（与后台 ApiException.withField 一致），
 * 响应带 fieldErrors，表单把信息显示在该字段下
 */
export function mockError(
  request: Request,
  message: Localized | MockMessageKey,
  status: number,
  field?: string,
) {
  const text = (typeof message === 'string' ? MESSAGES[message] : message)[langOf(request)]
  return HttpResponse.json(
    field ? { message: text, fieldErrors: { [field]: text } } : { message: text },
    { status },
  )
}

/**
 * 金额小数位超过币种允许的位数时返回 400（与后台 Money.requireScale 一致）；合法返回 null。
 */
export function checkAmountScale(
  request: Request,
  amount: string | null | undefined,
  currency: string,
): Response | null {
  if (!amount) return null
  const digits = currencyDigits(currency)
  if (amountScale(amount) <= digits) return null
  const text: Localized = {
    'zh-CN': `${currency} 的金额最多 ${digits} 位小数`,
    ja: `${currency} の金額は小数点以下 ${digits} 桁までです`,
    en: `The amount for ${currency} can have at most ${digits} decimal places`,
  }
  return HttpResponse.json(
    { message: text[langOf(request)], code: 'error.amountScale' },
    { status: 400 },
  )
}

/** 按币种统一金额的小数位（与后台 Money.scaled 一致）：JPY "1000.00" → "1000"，USD "5" → "5.00" */
export function scaledAmount(amount: string | null | undefined, currency: string) {
  if (!amount) return amount ?? null
  const digits = currencyDigits(currency)
  const [int, frac = ''] = amount.split('.')
  return digits ? `${int}.${frac.padEnd(digits, '0').slice(0, digits)}` : int
}

/**
 * 乐观锁：请求中的 version 与当前数据不一致时返回 409（与后台一致）；一致返回 null。
 * 业务系统的 mock 更新接口也应调用，并在更新后把 version 加 1。
 */
export function checkVersion(
  request: Request,
  current: { version: number },
  body: { version?: number | null },
): Response | null {
  if (body.version === undefined || body.version === null || body.version === current.version)
    return null
  return HttpResponse.json(
    { message: MESSAGES.optimisticLock[langOf(request)], code: 'error.optimisticLock' },
    { status: 409 },
  )
}

/** 删除请求的 version（查询参数），用于 checkVersion */
export function versionParam(request: Request): { version: number | null } {
  const v = new URL(request.url).searchParams.get('version')
  return { version: v === null ? null : Number(v) }
}

interface State {
  /** autoRoles 不保存（输出时由 roleSource 计算） */
  users: (SysUser & { password: string | null })[]
  /** 已删除的用户（后台为逻辑删除）：只用于按 ID 回显姓名 */
  deletedUsers: SysUser[]
  roles: Role[]
  auditLogs: AuditLog[]
  auditChanges: AuditChange[]
  files: Map<string, { info: FileInfo; blob: Blob }>
  jobs: MockJob[]
  notifications: MockNotification[]
  /** 设置密码链接：令牌 → 用户（mock 中直接以令牌为键） */
  passwordTokens: Map<
    string,
    { userId: string; purpose: PasswordLinkPurpose; expiresAt: string; usedAt: string | null }
  >
}

/** system.notify 的参数 */
export interface MockNotificationOptions {
  type: string
  /** 通知的文字（按查看时的语言显示） */
  title: Localized
  /** 点击后打开的画面（路由路径，可带查询参数） */
  link?: string
}

interface MockNotification {
  userId: string
  notification: Omit<AppNotification, 'title'>
  title: Localized
}

/** 模拟任务的执行结果 */
export interface MockJobResult {
  /** 结果说明（提交时的语言） */
  message?: string
  /** 结果文件 */
  file?: { name: string; content: BlobPart; contentType?: string }
}

/** system.submitJob 的参数 */
export interface MockJobOptions {
  type: string
  /** 任务名称（按查看时的语言显示） */
  title: Localized
  /** 模拟的执行时间（毫秒），默认 2000，期间进度逐渐增加 */
  durationMs?: number
  /**
   * 执行（到达执行时间后调用一次），参数为提交时的语言。抛出 Error 时任务失败，错误信息为 Error 的 message
   */
  run?: (lang: Lang) => MockJobResult | Promise<MockJobResult>
}

interface MockJob {
  job: Omit<Job, 'title'>
  title: Localized
  lang: Lang
  durationMs: number
  run?: MockJobOptions['run']
}

const ALLOWED_EXTENSIONS = [
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'txt',
  'csv',
  'xlsx',
  'xls',
  'docx',
  'doc',
  'pptx',
  'ppt',
  'zip',
]

/** 两个对象的字段差异（值转为字符串，与后台一致） */
function diff(before?: object | null, after?: object | null): FieldChange[] {
  const fmt = (v: unknown) =>
    v === null || v === undefined || v === ''
      ? null
      : Array.isArray(v)
        ? v.map(String).sort()
        : [String(v)]
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])
  const out: FieldChange[] = []
  for (const k of keys) {
    if (AUDIT_SKIP.includes(k)) continue
    const o = fmt((before as Record<string, unknown> | null)?.[k])
    const n = fmt((after as Record<string, unknown> | null)?.[k])
    if (JSON.stringify(o) !== JSON.stringify(n)) out.push({ field: k, old: o, new: n })
  }
  return out
}

const now = () => new Date().toISOString()

/** 不记入修改历史的字段（与后台一致） */
const AUDIT_SKIP = [
  'id',
  'version',
  'createdAt',
  'createdByName',
  'updatedAt',
  'updatedByName',
  'password',
  'locked',
  'lastLoginAt',
]

/** 初始化数据：没有操作人 */
export function seeded(createdAt: string = now()): AuditFields {
  return { createdAt, createdByName: null, updatedAt: createdAt, updatedByName: null }
}
let seq = 0
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++seq}`

export function createSystemMocks(options: SystemMockOptions = {}) {
  const API = options.apiBase ?? '*/api'
  // 与后台一致：业务权限在前，框架权限（系统管理）在后
  const groups: MockPermissionGroup[] = [
    ...(options.permissionGroups ?? []),
    ...[
      ...SYSTEM_GROUPS,
      ...(options.aiFormFill || options.aiChat || options.aiSearch || options.aiReports
        ? [AI_GROUP]
        : []),
    ].map((g) => ({ ...g, section: SYSTEM_SECTION })),
  ]
  const aiPermission = options.aiPermission ?? 'system:ai:use'
  const state: State = {
    users: [],
    deletedUsers: [],
    roles: [],
    auditLogs: [],
    auditChanges: [],
    files: new Map(),
    jobs: [],
    notifications: [],
    passwordTokens: new Map(),
  }

  function reset() {
    const base = new Date('2026-01-01').getTime()
    state.deletedUsers = []
    state.auditLogs = []
    state.auditChanges = []
    state.files = new Map()
    state.jobs = []
    state.notifications = []
    state.passwordTokens = new Map()
    approvalMocks.reset()
    state.roles = [
      {
        id: 'r-admin',
        code: 'admin',
        name: '超级管理员',
        description: null,
        builtIn: true,
        permissions: ['*'],
        version: 0,
        ...seeded(),
      },
      ...(options.roles ?? []).map((r) => ({
        id: `r-${r.code}`,
        code: r.code,
        name: r.name,
        description: r.description ?? null,
        builtIn: false,
        permissions: r.permissions,
        version: 0,
        ...seeded(),
      })),
    ]
    const accounts = [
      {
        username: 'admin',
        password: 'admin123',
        name: '管理员',
        roles: ['admin'],
      },
      ...(options.users ?? []),
    ]
    state.users = accounts.map((u, i) => ({
      id: `u-${u.username}`,
      username: u.username,
      password: u.password,
      passwordSet: u.password !== null,
      name: u.name,
      email: `${u.username}@example.com`,
      phone: null,
      roleIds: u.roles.map((code) => `r-${code}`),
      autoRoles: [],
      status: 'active',
      locked: false,
      lastLoginAt: null,
      version: 0,
      ...seeded(new Date(base + i * 86_400_000).toISOString()),
    }))
  }
  const approvalMocks = createApprovalMocks({
    api: API,
    types: options.approvalTypes ?? [],
    users: () => state.users,
    currentUser: (request) => currentUser(request),
    permissionsOf: (user) => permissionsOf(user),
    notify: (request, userIds, o) => notify(request, userIds, o),
    langOf,
    newId,
  })
  reset()

  const tokenOf = (userId: string) => `mock-token-${userId}`

  /** 自动分配的角色（与后台 AutoRoles 相同：忽略内置角色、不存在的角色，同一角色只保留第一个来源） */
  function autoRolesOf(user: Pick<SysUser, 'id'>): AssignedRole[] {
    const seen = new Set<string>()
    return (options.roleSource?.(user.id) ?? []).flatMap(({ roleCode, source }) => {
      const role = state.roles.find((r) => r.code === roleCode && !r.builtIn)
      if (!role || seen.has(role.id)) return []
      seen.add(role.id)
      return [{ roleId: role.id, source }]
    })
  }

  /** 有效角色 = 手动 ∪ 自动 */
  function effectiveRoleIds(user: Pick<SysUser, 'id' | 'roleIds'>) {
    return [...new Set([...user.roleIds, ...autoRolesOf(user).map((a) => a.roleId)])]
  }

  function permissionsOf(user: Pick<SysUser, 'id' | 'roleIds'>): string[] {
    const ids = effectiveRoleIds(user)
    const perms = new Set(
      state.roles.filter((r) => ids.includes(r.id)).flatMap((r) => r.permissions),
    )
    return perms.has('*') ? ['*'] : [...perms].sort()
  }

  /**
   * 通知对象：拥有权限的启用中的用户（exclude 除外）。明确拥有的人优先，没有时为超级管理员
   * （与后台 PermissionHolders.recipients 相同）
   */
  function permissionRecipients(permission: string, exclude: string[] = []) {
    const active = state.users.filter((u) => u.status === 'active' && !exclude.includes(u.id))
    const explicit = active.filter((u) => permissionsOf(u).includes(permission))
    return (explicit.length ? explicit : active.filter((u) => permissionsOf(u).includes('*'))).map(
      (u) => u.id,
    )
  }

  function toCurrentUser(user: SysUser): CurrentUser {
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      avatar: null,
      roles: state.roles.filter((r) => effectiveRoleIds(user).includes(r.id)).map((r) => r.code),
      permissions: permissionsOf(user),
    }
  }

  function currentUser(request: Request) {
    const token = request.headers.get('Authorization')?.replace('Bearer ', '')
    return state.users.find((u) => u.status === 'active' && tokenOf(u.id) === token)
  }

  /** 新建时的创建 / 更新信息（操作人为当前登录用户） */
  function created(request: Request): AuditFields {
    const at = now()
    const name = currentUser(request)?.name ?? null
    return { createdAt: at, createdByName: name, updatedAt: at, updatedByName: name }
  }

  /** 修改时的更新信息 */
  function touched(request: Request): Pick<AuditFields, 'updatedAt' | 'updatedByName'> {
    return { updatedAt: now(), updatedByName: currentUser(request)?.name ?? null }
  }

  /** 校验登录与权限；通过返回 null，否则返回 401/403 响应 */
  function authorize(request: Request, permission?: string): Response | null {
    const user = currentUser(request)
    if (!user) return mockError(request, 'sessionExpired', 401)
    const perms = permissionsOf(user)
    if (permission && !perms.includes('*') && !perms.includes(permission)) {
      return mockError(request, 'forbidden', 403)
    }
    return null
  }

  const publicUser = ({ password, ...u }: State['users'][number]): SysUser => ({
    ...u,
    passwordSet: password !== null,
    autoRoles: autoRolesOf(u),
  })

  /**
   * 记录操作日志（及字段变更）。业务系统的 mock 接口在写操作后调用，
   * 使操作日志页面和修改历史在 mock 模式下也有数据。
   */
  function audit(
    request: Request,
    entry: {
      action: string
      targetType?: string
      targetId?: string
      success?: boolean
      errorCode?: string
      before?: object | null
      after?: object | null
      actor?: { id: string; username: string }
    },
  ) {
    const user = entry.actor ?? currentUser(request)
    const log: AuditLog = {
      id: newId('log'),
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      userId: user?.id ?? null,
      username: user?.username ?? null,
      success: entry.success ?? true,
      errorCode: entry.errorCode ?? null,
      ip: '127.0.0.1',
      durationMs: 12,
      createdAt: now(),
    }
    state.auditLogs.unshift(log)
    if (log.success && entry.targetType && entry.targetId && (entry.before || entry.after)) {
      const changes = diff(entry.before, entry.after)
      if (changes.length) {
        state.auditChanges.unshift({
          id: newId('chg'),
          logId: log.id,
          entityType: entry.targetType,
          entityId: entry.targetId,
          operation: !entry.before ? 'create' : !entry.after ? 'delete' : 'update',
          changes,
          userId: log.userId,
          username: log.username,
          createdAt: log.createdAt,
        })
      }
    }
  }

  /**
   * 发出设置密码链接（与后台 PasswordLinkService 相同：没有密码为邀请 72 小时、有密码为重置 24 小时，
   * 之前未使用的链接失效）。返回路径形式的链接（/set-password?token=…）
   */
  function issuePasswordLink(userId: string) {
    const user = state.users.find((u) => u.id === userId)
    const purpose: PasswordLinkPurpose = user?.password === null ? 'invite' : 'reset'
    for (const [k, v] of state.passwordTokens)
      if (v.userId === userId && !v.usedAt) state.passwordTokens.delete(k)
    const token = newId('pwd')
    const hours = purpose === 'invite' ? 72 : 24
    const expiresAt = new Date(Date.now() + hours * 3_600_000).toISOString()
    state.passwordTokens.set(token, { userId, purpose, expiresAt, usedAt: null })
    return { token, purpose, expiresAt, url: `/set-password?token=${encodeURIComponent(token)}` }
  }

  function validPasswordToken(request: Request, token: string) {
    const entry = state.passwordTokens.get(token)
    const user = entry && state.users.find((u) => u.id === entry.userId)
    if (!entry || !user) return { error: mockError(request, 'passwordLinkInvalid', 400) }
    if (entry.usedAt) return { error: mockError(request, 'passwordLinkUsed', 400) }
    if (entry.expiresAt < now()) return { error: mockError(request, 'passwordLinkExpired', 400) }
    return { user, entry }
  }

  const handlers = [
    http.post(`${API}/auth/login`, async ({ request }) => {
      await delay(300)
      const { username, password } = (await request.json()) as {
        username: string
        password: string
      }
      const user = state.users.find(
        (u) => u.username.toLowerCase() === username.trim().toLowerCase(),
      )
      if (!user || user.password === null || user.password !== password) {
        audit(request, {
          action: 'auth.login',
          success: false,
          errorCode: 'error.badCredentials',
          actor: { id: '', username },
        })
        return mockError(request, 'badCredentials', 400)
      }
      if (user.status !== 'active') return mockError(request, 'accountDisabled', 403)
      user.lastLoginAt = now()
      audit(request, { action: 'auth.login', targetType: 'user', targetId: user.id, actor: user })
      return HttpResponse.json({ token: tokenOf(user.id), user: toCurrentUser(user) })
    }),
    http.get(`${API}/auth/me`, ({ request }) => {
      const user = currentUser(request)
      return user
        ? HttpResponse.json(toCurrentUser(user))
        : mockError(request, 'sessionExpired', 401)
    }),
    http.post(`${API}/auth/logout`, () => new HttpResponse(null, { status: 204 })),
    http.get(
      `${API}/settings/money`,
      ({ request }) =>
        authorize(request) ??
        HttpResponse.json({
          currencies: options.currencies ?? [],
          defaultCurrency: options.currencies?.[0] ?? null,
        }),
    ),
    http.get(`${API}/ai/settings`, ({ request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const permitted = !aiPermission || authorize(request, aiPermission) === null
      return HttpResponse.json({
        formFill: !!options.aiFormFill && permitted,
        chat: !!options.aiChat && permitted,
        search: !!options.aiSearch && permitted,
        report: !!options.aiReports && permitted,
      })
    }),
    http.post(`${API}/ai/form-fill`, async ({ request }) => {
      if (!options.aiFormFill) return mockError(request, 'aiUnavailable', 503)
      const denied = authorize(request, aiPermission || undefined)
      if (denied) return denied
      const form = await request.formData()
      const part = form.get('request')
      const body = JSON.parse(
        typeof part === 'string' ? part : ((await part?.text()) ?? '{}'),
      ) as AiFormFillRequest
      const file = form.get('file')
      const attached = file instanceof File ? file : undefined
      if (!body.text?.trim() && !attached) return mockError(request, 'aiFormFillEmpty', 400)
      await delay(600)
      const result = await options.aiFormFill(body, attached)
      const names = new Set(body.fields.map((f) => f.name))
      const values = Object.fromEntries(Object.entries(result).filter(([k]) => names.has(k)))
      return HttpResponse.json({ values })
    }),
    http.post(`${API}/ai/form-fill/rows`, async ({ request }) => {
      if (!options.aiFormFill || !options.aiFormFillRows)
        return mockError(request, 'aiUnavailable', 503)
      const denied = authorize(request, aiPermission || undefined)
      if (denied) return denied
      const form = await request.formData()
      const part = form.get('request')
      const body = JSON.parse(
        typeof part === 'string' ? part : ((await part?.text()) ?? '{}'),
      ) as AiFormFillRequest
      const file = form.get('file')
      const attached = file instanceof File ? file : undefined
      if (!body.text?.trim() && !attached) return mockError(request, 'aiFormFillEmpty', 400)
      await delay(600)
      const names = new Set(body.fields.map((f) => f.name))
      const rows = (await options.aiFormFillRows(body, attached))
        .map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => names.has(k))))
        .filter((r) => Object.keys(r).length)
      return HttpResponse.json({ rows })
    }),
    http.post(`${API}/ai/search`, async ({ request }) => {
      if (!options.aiSearch) return mockError(request, 'aiUnavailable', 503)
      const denied = authorize(request, aiPermission || undefined)
      if (denied) return denied
      const body = (await request.json()) as AiFormFillRequest
      if (!body.text?.trim()) return mockError(request, 'aiSearchEmpty', 400)
      await delay(400)
      const raw = await options.aiSearch(body)
      const result = isSearchResult(raw) ? raw : { values: raw }
      const names = new Set(body.fields.map((f) => f.name))
      const values = Object.fromEntries(Object.entries(result.values).filter(([k]) => names.has(k)))
      return HttpResponse.json({
        values,
        // 与后台一致：请求中没有条件式的写法时不返回条件式
        expression: body.expression ? (result.expression ?? null) : null,
        unmatched: result.unmatched ?? null,
      })
    }),
    http.post(`${API}/ai/chat`, async ({ request }) => {
      if (!options.aiChat) return mockError(request, 'aiUnavailable', 503)
      const denied = authorize(request, aiPermission || undefined)
      if (denied) return denied
      const body = (await request.json()) as AiChatRequest
      if (body.messages.at(-1)?.role !== 'user') return mockError(request, 'aiChatLastNotUser', 400)
      await delay(600)
      const result = await options.aiChat(body, langOf(request))
      const answer = typeof result === 'string' ? { content: result } : result
      return HttpResponse.json({ names: {}, proposals: [], charts: {}, queries: [], ...answer })
    }),
    http.post(`${API}/ai/reports/:type`, async ({ params, request }) => {
      if (!options.aiReports) return mockError(request, 'aiUnavailable', 503)
      const denied = authorize(request, aiPermission || undefined)
      if (denied) return denied
      const type = String(params.type)
      const report = Object.hasOwn(options.aiReports, type) ? options.aiReports[type] : undefined
      if (!report) return mockError(request, 'notFound', 404)
      const forbidden = report.permission ? authorize(request, report.permission) : null
      if (forbidden) return forbidden
      const text = await request.text()
      const body = (text ? JSON.parse(text) : {}) as Record<string, unknown>
      const name = report.fileName?.(body) ?? `${type}-${now().slice(0, 10)}`
      return submitJob(request, {
        type: 'ai.report',
        title: MESSAGES.aiReportTitle,
        run: async (lang) => ({
          message: MESSAGES.aiReportDone[lang],
          file: {
            name: `${name}.md`,
            content: await report.run(body, lang),
            contentType: 'text/markdown',
          },
        }),
      })
    }),
    http.post(`${API}/ai/actions/:action`, async ({ params, request }) => {
      if (!options.aiChat) return mockError(request, 'aiUnavailable', 503)
      const denied = authorize(request, aiPermission || undefined)
      if (denied) return denied
      const action = options.aiActions?.[String(params.action)]
      if (!action) return mockError(request, 'notFound', 404)
      await delay(300)
      const result = await action((await request.json()) as Record<string, unknown>, request)
      return result instanceof Response ? result : HttpResponse.json({ message: result })
    }),
    // 设置密码页面（不登录）也使用
    http.get(`${API}/auth/password-policy`, () => HttpResponse.json({ minLength: 8 })),
    http.post(`${API}/auth/password-link/verify`, async ({ request }) => {
      const { token } = (await request.json()) as { token: string }
      const found = validPasswordToken(request, token)
      if ('error' in found) return found.error
      const { user, entry } = found
      return HttpResponse.json({
        username: user.username,
        name: user.name,
        purpose: entry.purpose,
        expiresAt: entry.expiresAt,
      })
    }),
    http.post(`${API}/auth/password-link`, async ({ request }) => {
      const { token, password } = (await request.json()) as { token: string; password: string }
      const found = validPasswordToken(request, token)
      if ('error' in found) return found.error
      if (password.length < 8) return mockError(request, 'passwordTooShort', 400, 'password')
      const { user, entry } = found
      user.password = password
      user.passwordSet = true
      user.locked = false
      entry.usedAt = now()
      for (const [k, v] of state.passwordTokens)
        if (v.userId === user.id && !v.usedAt) state.passwordTokens.delete(k)
      audit(request, {
        action: 'auth.setPassword',
        targetType: 'user',
        targetId: user.id,
        actor: user,
      })
      return new HttpResponse(null, { status: 204 })
    }),
    http.put(`${API}/auth/password`, async ({ request }) => {
      const user = currentUser(request)
      if (!user) return mockError(request, 'sessionExpired', 401)
      const body = (await request.json()) as { oldPassword: string; newPassword: string }
      if (body.oldPassword !== user.password)
        return mockError(request, 'oldPasswordIncorrect', 400, 'oldPassword')
      user.password = body.newPassword
      return new HttpResponse(null, { status: 204 })
    }),

    http.get(`${API}/system/permissions`, ({ request }) => {
      const denied = authorize(request, 'system:role:view')
      if (denied) return denied
      const lang = langOf(request)
      const tree: PermissionGroup[] = groups.map((g) => ({
        code: g.code,
        label: g.label[lang],
        section: g.section?.[lang] ?? null,
        permissions: g.permissions.map((p) => ({ code: p.code, label: p.label[lang] })),
      }))
      return HttpResponse.json(tree)
    }),

    http.get(`${API}/system/users/options`, async ({ request }) => {
      const denied = authorize(request, options.userOptionsPermission ?? 'system:user:view')
      if (denied) return denied
      await delay(200)
      const url = new URL(request.url)
      const ids = url.searchParams.get('ids')?.split(',').filter(Boolean)
      const keyword = url.searchParams.get('keyword')?.trim().toLowerCase()
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit') ?? 20), 1), 50)
      const byUsername = (a: SysUser, b: SysUser) => a.username.localeCompare(b.username)
      const list = ids?.length
        ? // 回显已选的值：已删除的用户也返回（与后台一致）
          [...state.users, ...state.deletedUsers].filter((u) => ids.includes(u.id)).sort(byUsername)
        : state.users
            .filter(
              (u) =>
                u.status === 'active' &&
                (!keyword || [u.username, u.name].some((v) => v.toLowerCase().includes(keyword))),
            )
            .sort(byUsername)
            .slice(0, limit)
      return HttpResponse.json(list.map(({ id, username, name }) => ({ id, username, name })))
    }),
    http.get(`${API}/system/users`, async ({ request }) => {
      const denied = authorize(request, 'system:user:view')
      if (denied) return denied
      await delay(200)
      const url = new URL(request.url)
      const page = Number(url.searchParams.get('page') ?? 1)
      const pageSize = Number(url.searchParams.get('pageSize') ?? 10)
      const keyword = url.searchParams.get('keyword')?.toLowerCase()
      const status = url.searchParams.get('status')
      const roleId = url.searchParams.get('roleId')
      const sort = url.searchParams.get('sort')
      let list = state.users.filter(
        (u) =>
          (!keyword ||
            [u.username, u.name, u.email ?? ''].some((v) => v.toLowerCase().includes(keyword))) &&
          (!status || u.status === status) &&
          (!roleId || effectiveRoleIds(u).includes(roleId)),
      )
      const [field, dir] = (sort ?? 'createdAt.desc').split('.') as [keyof SysUser, string]
      list = [...list].sort((a, b) => {
        const x = String(a[field] ?? '')
        const y = String(b[field] ?? '')
        return (x > y ? 1 : x < y ? -1 : 0) * (dir === 'desc' ? -1 : 1)
      })
      return HttpResponse.json({
        list: list.slice((page - 1) * pageSize, page * pageSize).map(publicUser),
        total: list.length,
        page,
        pageSize,
      })
    }),
    http.post(`${API}/system/users`, async ({ request }) => {
      const denied = authorize(request, 'system:user:edit')
      if (denied) return denied
      const data = (await request.json()) as Omit<
        SysUser,
        'id' | 'locked' | 'passwordSet' | keyof AuditFields
      >
      if (state.users.some((u) => u.username.toLowerCase() === data.username.toLowerCase())) {
        return mockError(request, 'usernameExists', 409, 'username')
      }
      // 不设定初始密码：本人通过设置密码链接设置
      const user = {
        ...data,
        password: null,
        passwordSet: false,
        id: newId('u'),
        locked: false,
        lastLoginAt: null,
        version: 0,
        ...created(request),
      }
      state.users.unshift(user)
      audit(request, {
        action: 'user.create',
        targetType: 'user',
        targetId: user.id,
        after: publicUser(user),
      })
      return HttpResponse.json(publicUser(user), { status: 201 })
    }),
    http.get(`${API}/system/users/:id`, ({ params, request }) => {
      const denied = authorize(request, 'system:user:view')
      if (denied) return denied
      const user = state.users.find((u) => u.id === params.id)
      return user ? HttpResponse.json(publicUser(user)) : mockError(request, 'notFound', 404)
    }),
    http.put(`${API}/system/users/:id`, async ({ params, request }) => {
      const denied = authorize(request, 'system:user:edit')
      if (denied) return denied
      const user = state.users.find((u) => u.id === params.id)
      if (!user) return mockError(request, 'notFound', 404)
      const body = (await request.json()) as Partial<SysUser>
      const conflict = checkVersion(request, user, body)
      if (conflict) return conflict
      const before = publicUser({ ...user })
      Object.assign(user, body, { version: user.version + 1 }, touched(request))
      audit(request, {
        action: 'user.update',
        targetType: 'user',
        targetId: user.id,
        before,
        after: publicUser(user),
      })
      return HttpResponse.json(publicUser(user))
    }),
    http.post(`${API}/system/users/:id/password-link`, async ({ params, request }) => {
      const denied = authorize(request, 'system:user:edit')
      if (denied) return denied
      const user = state.users.find((u) => u.id === params.id)
      if (!user) return mockError(request, 'notFound', 404)
      const { delivery } = (await request.json()) as { delivery: 'mail' | 'link' }
      if (delivery === 'mail' && !user.email) return mockError(request, 'userEmailMissing', 400)
      const issued = issuePasswordLink(user.id)
      audit(request, { action: 'user.passwordLink', targetType: 'user', targetId: user.id })
      return HttpResponse.json({
        delivery,
        purpose: issued.purpose,
        url: delivery === 'link' ? issued.url : null,
        email: delivery === 'mail' ? user.email : null,
        expiresAt: issued.expiresAt,
      })
    }),
    http.delete(`${API}/system/users/:id`, ({ params, request }) => {
      const denied = authorize(request, 'system:user:edit')
      if (denied) return denied
      if (currentUser(request)?.id === params.id) return mockError(request, 'cannotDeleteSelf', 400)
      const target = state.users.find((u) => u.id === params.id)
      const conflict = target && checkVersion(request, target, versionParam(request))
      if (conflict) return conflict
      state.users = state.users.filter((u) => u.id !== params.id)
      if (target) state.deletedUsers.push(publicUser(target))
      return new HttpResponse(null, { status: 204 })
    }),

    http.get(`${API}/system/roles`, ({ request }) => {
      const user = currentUser(request)
      if (!user) return mockError(request, 'sessionExpired', 401)
      const perms = permissionsOf(user)
      const ok = ['*', 'system:role:view', 'system:user:view'].some((p) => perms.includes(p))
      return ok ? HttpResponse.json(state.roles) : mockError(request, 'forbidden', 403)
    }),
    http.post(`${API}/system/roles`, async ({ request }) => {
      const denied = authorize(request, 'system:role:edit')
      if (denied) return denied
      const data = (await request.json()) as Pick<
        Role,
        'code' | 'name' | 'description' | 'permissions'
      >
      if (state.roles.some((r) => r.code === data.code))
        return mockError(request, 'roleCodeExists', 409, 'code')
      const role: Role = {
        ...data,
        id: newId('r'),
        builtIn: false,
        version: 0,
        ...created(request),
      }
      state.roles.push(role)
      audit(request, { action: 'role.create', targetType: 'role', targetId: role.id, after: role })
      return HttpResponse.json(role, { status: 201 })
    }),
    http.put(`${API}/system/roles/:id`, async ({ params, request }) => {
      const denied = authorize(request, 'system:role:edit')
      if (denied) return denied
      const role = state.roles.find((r) => r.id === params.id)
      if (!role) return mockError(request, 'notFound', 404)
      const data = (await request.json()) as Pick<
        Role,
        'name' | 'description' | 'permissions' | 'version'
      >
      const conflict = checkVersion(request, role, data)
      if (conflict) return conflict
      const before = { ...role }
      Object.assign(role, role.builtIn ? { ...data, permissions: role.permissions } : data, {
        version: role.version + 1,
        ...touched(request),
      })
      audit(request, {
        action: 'role.update',
        targetType: 'role',
        targetId: role.id,
        before,
        after: role,
      })
      return HttpResponse.json(role)
    }),
    http.delete(`${API}/system/roles/:id`, ({ params, request }) => {
      const denied = authorize(request, 'system:role:edit')
      if (denied) return denied
      const target = state.roles.find((r) => r.id === params.id)
      const conflict = target && checkVersion(request, target, versionParam(request))
      if (conflict) return conflict
      if (target?.builtIn) return mockError(request, 'roleBuiltIn', 400)
      if (target && state.users.some((u) => autoRolesOf(u).some((a) => a.roleId === target.id)))
        return mockError(request, 'roleInUseBySource', 409)
      state.roles = state.roles.filter((r) => r.id !== params.id)
      state.users.forEach((u) => (u.roleIds = u.roleIds.filter((id) => id !== params.id)))
      return new HttpResponse(null, { status: 204 })
    }),

    http.get(`${API}/system/audit-logs`, ({ request }) => {
      const denied = authorize(request, 'system:audit:view')
      if (denied) return denied
      const url = new URL(request.url)
      const page = Number(url.searchParams.get('page') ?? 1)
      const pageSize = Number(url.searchParams.get('pageSize') ?? 20)
      const keyword = url.searchParams.get('keyword')?.toLowerCase()
      const success = url.searchParams.get('success')
      const targetType = url.searchParams.get('targetType')
      const targetId = url.searchParams.get('targetId')
      const list = state.auditLogs.filter(
        (l) =>
          (!keyword ||
            [l.username ?? '', l.action, l.targetId ?? ''].some((v) =>
              v.toLowerCase().includes(keyword),
            )) &&
          (!success || String(l.success) === success) &&
          (!targetType || l.targetType === targetType) &&
          (!targetId || l.targetId === targetId),
      )
      return HttpResponse.json({
        list: list.slice((page - 1) * pageSize, page * pageSize),
        total: list.length,
        page,
        pageSize,
      })
    }),
    http.get(`${API}/system/audit-logs/:id/changes`, ({ params, request }) => {
      const denied = authorize(request, 'system:audit:view')
      return denied ?? HttpResponse.json(state.auditChanges.filter((c) => c.logId === params.id))
    }),
    http.get(`${API}/system/audit-changes`, ({ request }) => {
      const denied = authorize(request, 'system:audit:view')
      if (denied) return denied
      const url = new URL(request.url)
      const type = url.searchParams.get('entityType')
      const id = url.searchParams.get('entityId')
      return HttpResponse.json(
        state.auditChanges.filter((c) => c.entityType === type && c.entityId === id),
      )
    }),

    http.get(`${API}/jobs/recent`, async ({ request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const mine = state.jobs.filter((j) => j.job.createdBy === currentUser(request)?.id)
      await Promise.all(mine.map(advance))
      return HttpResponse.json({
        active: mine.filter((j) => j.job.status === 'queued' || j.job.status === 'running').length,
        list: mine.slice(0, 10).map((j) => jobJson(request, j)),
      })
    }),
    http.get(`${API}/jobs`, async ({ request }) => {
      const params = new URL(request.url).searchParams
      const all = params.get('all') === 'true'
      const denied = authorize(request, all ? 'system:job:view' : undefined)
      if (denied) return denied
      const status = params.get('status')
      const list = state.jobs.filter(
        (j) =>
          (all || j.job.createdBy === currentUser(request)?.id) &&
          (!status || j.job.status === status),
      )
      await Promise.all(list.map(advance))
      const page = Number(params.get('page') ?? 1)
      const pageSize = Number(params.get('pageSize') ?? 20)
      return HttpResponse.json({
        list: list.slice((page - 1) * pageSize, page * pageSize).map((j) => jobJson(request, j)),
        total: list.length,
        page,
        pageSize,
      })
    }),
    http.get(`${API}/jobs/:id`, async ({ params, request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const j = readableJob(request, String(params.id))
      if (!j) return mockError(request, 'notFound', 404)
      await advance(j)
      return HttpResponse.json(jobJson(request, j))
    }),
    http.post(`${API}/jobs/:id/cancel`, async ({ params, request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const j = readableJob(request, String(params.id))
      if (!j) return mockError(request, 'notFound', 404)
      await advance(j)
      if (j.job.status === 'queued') {
        Object.assign(j.job, { status: 'cancelled', cancelRequested: true, finishedAt: now() })
      } else if (j.job.status === 'running') {
        j.job.cancelRequested = true
      } else {
        return mockError(request, 'jobNotCancellable', 409)
      }
      audit(request, { action: 'job.cancel', targetType: 'job', targetId: j.job.id })
      return HttpResponse.json(jobJson(request, j))
    }),

    http.post(`${API}/files`, async ({ request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const file = (await request.formData()).get('file')
      if (!(file instanceof File)) return mockError(request, 'notFound', 400)
      const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
      if (!ALLOWED_EXTENSIONS.includes(ext)) return mockError(request, 'fileTypeNotAllowed', 400)
      await delay(200)
      const info: FileInfo = {
        id: newId('f'),
        name: file.name,
        contentType: file.type || 'application/octet-stream',
        size: file.size,
        uploadedBy: currentUser(request)?.id ?? null,
        createdAt: now(),
      }
      state.files.set(info.id, { info, blob: file })
      audit(request, { action: 'file.upload', targetType: 'file', targetId: info.id })
      return HttpResponse.json(info, { status: 201 })
    }),
    http.get(`${API}/files`, ({ request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const ids = new URL(request.url).searchParams.getAll('ids')
      return HttpResponse.json(ids.map((id) => state.files.get(id)?.info).filter(Boolean))
    }),
    http.get(`${API}/files/:id`, ({ params, request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const f = state.files.get(String(params.id))
      return f ? HttpResponse.json(f.info) : mockError(request, 'notFound', 404)
    }),
    http.get(`${API}/files/:id/content`, ({ params, request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const f = state.files.get(String(params.id))
      if (!f) return mockError(request, 'notFound', 404)
      return new HttpResponse(f.blob, {
        headers: {
          'Content-Type': f.info.contentType,
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.info.name)}`,
        },
      })
    }),
    http.delete(`${API}/files/:id`, ({ params, request }) => {
      const denied = authorize(request)
      if (denied) return denied
      state.files.delete(String(params.id))
      return new HttpResponse(null, { status: 204 })
    }),

    http.get(`${API}/notifications/unread-count`, ({ request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const me = currentUser(request)?.id
      return HttpResponse.json({
        count: state.notifications.filter((n) => n.userId === me && !n.notification.read).length,
      })
    }),
    http.get(`${API}/notifications`, ({ request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const params = new URL(request.url).searchParams
      const me = currentUser(request)?.id
      const unread = params.get('unread') === 'true'
      const list = state.notifications.filter(
        (n) => n.userId === me && (!unread || !n.notification.read),
      )
      const page = Number(params.get('page') ?? 1)
      const pageSize = Number(params.get('pageSize') ?? 20)
      return HttpResponse.json({
        list: list
          .slice((page - 1) * pageSize, page * pageSize)
          .map((n) => ({ ...n.notification, title: n.title[langOf(request)] })),
        total: list.length,
        page,
        pageSize,
      })
    }),
    http.post(`${API}/notifications/read-all`, ({ request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const me = currentUser(request)?.id
      state.notifications
        .filter((n) => n.userId === me)
        .forEach((n) => (n.notification.read = true))
      return new HttpResponse(null, { status: 204 })
    }),
    http.post(`${API}/notifications/:id/read`, ({ params, request }) => {
      const denied = authorize(request)
      if (denied) return denied
      const n = state.notifications.find(
        (x) => x.notification.id === params.id && x.userId === currentUser(request)?.id,
      )
      if (!n) return mockError(request, 'notFound', 404)
      n.notification.read = true
      return new HttpResponse(null, { status: 204 })
    }),
    ...approvalMocks.handlers,
  ]

  /**
   * 请求中的币种 → 实际币种（与后台 Currencies.resolve 一致）：省略时为默认币种，未启用的币种返回 400 响应。
   * @example const currency = system.resolveCurrency(request, data.currency); if (currency instanceof Response) return currency
   */
  function resolveCurrency(request: Request, requested?: string | null): string | Response {
    const enabled = options.currencies ?? []
    if (!requested) {
      return enabled[0] ?? HttpResponse.json({ message: 'currency required' }, { status: 400 })
    }
    if (enabled.length && !enabled.includes(requested)) {
      const text: Localized = {
        'zh-CN': `系统未启用币种 ${requested}`,
        ja: `通貨 ${requested} はこのシステムでは使用できません`,
        en: `Currency ${requested} is not enabled in this system`,
      }
      return HttpResponse.json(
        { message: text[langOf(request)], code: 'error.currencyNotAllowed' },
        { status: 400 },
      )
    }
    return requested
  }

  // ---------- 后台任务 ----------

  const jobJson = (request: Request, j: MockJob): Job => ({
    ...j.job,
    title: j.title[langOf(request)],
  })

  function readableJob(request: Request, id: string) {
    const j = state.jobs.find((x) => x.job.id === id)
    if (!j) return undefined
    const user = currentUser(request)
    const perms = user ? permissionsOf(user) : []
    const canViewAll = perms.includes('*') || perms.includes('system:job:view')
    return j.job.createdBy === user?.id || canViewAll ? j : undefined
  }

  /** 按经过的时间推进任务（查询时计算，不用定时器）：等待 → 执行中（进度增加）→ 结束 */
  async function advance(j: MockJob) {
    const job = j.job
    const elapsed = Date.now() - new Date(job.createdAt).getTime()
    const set = (status: JobStatus, patch: Partial<Job> = {}) =>
      Object.assign(job, { status, finishedAt: now(), ...patch })
    if (job.status === 'queued' && elapsed >= 300) {
      Object.assign(job, { status: 'running', startedAt: now(), attempts: 1 })
    }
    if (job.status !== 'running') return
    if (job.cancelRequested) return set('cancelled')
    job.progress = Math.min(99, Math.floor(((elapsed - 300) / j.durationMs) * 100))
    if (elapsed < 300 + j.durationMs) return
    try {
      const result = (await j.run?.(j.lang)) ?? {}
      let resultFile: FileInfo | null = null
      if (result.file) {
        const blob = new Blob([result.file.content], {
          type: result.file.contentType ?? 'text/csv',
        })
        resultFile = {
          id: newId('f'),
          name: result.file.name,
          contentType: blob.type,
          size: blob.size,
          uploadedBy: job.createdBy ?? null,
          createdAt: now(),
        }
        state.files.set(resultFile.id, { info: resultFile, blob })
      }
      set('succeeded', { progress: 100, message: result.message ?? null, resultFile })
    } catch (e) {
      set('failed', { errorMessage: e instanceof Error ? e.message : MESSAGES.jobFailed[j.lang] })
    }
  }

  /**
   * 提交模拟的后台任务（业务系统的 mock 接口中调用），返回值直接作为响应（202）：
   * return system.submitJob(request, { type: 'customer.export', title: {...}, run: (lang) => ({ file }) })
   */
  function submitJob(request: Request, options: MockJobOptions) {
    const user = currentUser(request)
    const j: MockJob = {
      job: {
        id: newId('job'),
        type: options.type,
        status: 'queued',
        progress: 0,
        message: null,
        resultFile: null,
        errorMessage: null,
        attempts: 0,
        maxAttempts: 1,
        cancelRequested: false,
        createdBy: user?.id ?? null,
        createdByName: user?.name ?? null,
        createdAt: now(),
        startedAt: null,
        finishedAt: null,
      },
      title: options.title,
      lang: langOf(request),
      durationMs: options.durationMs ?? 2000,
      run: options.run,
    }
    state.jobs.unshift(j)
    return HttpResponse.json(jobJson(request, j), { status: 202 })
  }

  /**
   * 发送模拟的通知（与后台 NotificationService.notify 一致：不通知操作人本人、已禁用的用户），返回通知的人数：
   * system.notify(request, userIds, { type: 'customer.shared', title: {...}, link: '/customers' })
   */
  function notify(request: Request, userIds: string[], options: MockNotificationOptions) {
    const actor = currentUser(request)
    const targets = state.users.filter(
      (u) => userIds.includes(u.id) && u.id !== actor?.id && u.status === 'active',
    )
    for (const u of targets) {
      state.notifications.unshift({
        userId: u.id,
        title: options.title,
        notification: {
          id: newId('n'),
          type: options.type,
          link: options.link ?? null,
          read: false,
          actorName: actor?.name ?? null,
          createdAt: now(),
        },
      })
    }
    return targets.length
  }

  return {
    handlers,
    reset,
    authorize,
    currentUser,
    audit,
    created,
    touched,
    resolveCurrency,
    submitJob,
    notify,
    permissionRecipients,
    /** 发出设置密码链接（业务系统 mock 中创建账号后测试用），返回令牌与链接 */
    issuePasswordLink,
    /** 提交申请（返回 201 或错误响应），见 MockApprovalType */
    submitApproval: approvalMocks.submitApproval,
    /** 差し戻し后再申请 */
    resubmitApproval: approvalMocks.resubmitApproval,
    /** 申请内容 */
    approvalPayload: approvalMocks.approvalPayload,
    /** 对象的进行中（承认中・差し戻し中）申请，没有时 undefined（后台 ApprovalService.active） */
    activeApproval: approvalMocks.activeApproval,
    state,
  }
}
