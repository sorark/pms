import { z } from 'zod'
import { tr, zodMsg } from '../i18n/translate'
import type { AuditFields, PageParams } from '../core/types/api'
import type { FileInfo } from '../core/files'
import { getPasswordMinLength } from './password-policy'

/** 密码：最短长度取自后台规则（见 usePasswordPolicy） */
const passwordField = () =>
  z.string().refine(
    (v) => v.length >= getPasswordMinLength(),
    zodMsg('validation.passwordMin', () => ({ count: getPasswordMinLength() })),
  )

/**
 * 系统管理接口的类型（后台 raku-system 提供）。
 * 业务系统在 src/api/contract.ts 中用 AssertEqual 与 OpenAPI 生成的类型核对。
 */
export const USER_STATUSES = ['active', 'disabled'] as const
export type UserStatus = (typeof USER_STATUSES)[number]

/** 自动分配的角色（后台 RoleSource）。source 为来源说明，如「権限ルール：人事部（含下级）」 */
export interface AssignedRole {
  roleId: string
  source: string
}

export interface SysUser extends AuditFields {
  id: string
  username: string
  name: string
  email?: string | null
  phone?: string | null
  /** 手动分配的角色（编辑表单中修改） */
  roleIds: string[]
  /** 自动分配的角色（业务系统的规则决定，只读） */
  autoRoles: AssignedRole[]
  status: UserStatus
  /** 登录失败过多被临时锁定 */
  locked: boolean
  /** 是否已设置密码（新建后本人通过设置密码链接设置前为 false，不能登录） */
  passwordSet: boolean
  lastLoginAt?: string | null
  /** 乐观锁版本号：编辑时原样提交 */
  version: number
}

/** 选择用户用的选项（/system/users/options），登录用户即可取得 */
export interface UserOption {
  id: string
  username: string
  name: string
}

export interface UserOptionQuery {
  keyword?: string
  /** 按 ID 取（回显已选的值） */
  ids?: string[]
  /** 最多条数，默认 20，上限 50 */
  limit?: number
}

export interface Role extends AuditFields {
  id: string
  code: string
  name: string
  description?: string | null
  /** 内置超级管理员：权限为 *，不可修改、删除 */
  builtIn: boolean
  permissions: string[]
  version: number
}

export interface PermissionGroup {
  code: string
  label: string
  /** 分类名（角色管理画面的小标题），没有时为 null */
  section?: string | null
  permissions: { code: string; label: string }[]
}

export interface UserQuery extends Partial<PageParams> {
  keyword?: string
  status?: UserStatus
  roleId?: string
  sort?: string
}

/** 下拉框“无”选项的值（Radix Select 不支持空字符串） */
export const NONE = '__none__'

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, zodMsg('validation.maxLength', { count: max }))
    .transform((v) => v || null)

const optionalEmail = z
  .string()
  .trim()
  .refine((v) => !v || z.email().safeParse(v).success, zodMsg('validation.email'))
  .transform((v) => v || null)

const userBase = {
  name: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(50, zodMsg('validation.maxLength', { count: 50 })),
  email: optionalEmail,
  phone: optionalText(30),
  roleIds: z.array(z.string()),
  status: z.enum(USER_STATUSES),
}

/** 编辑：带上读取时的 version（乐观锁） */
export const userUpdateSchema = z.object({ ...userBase, version: z.number() })
export const userCreateSchema = z.object({
  ...userBase,
  username: z
    .string()
    .trim()
    .min(3, zodMsg('validation.minLength', { count: 3 }))
    .max(50, zodMsg('validation.maxLength', { count: 50 }))
    .regex(
      /^[A-Za-z0-9_.@-]+$/,
      zodMsg('validation.input', () => ({ label: tr('system.user.fields.username') })),
    ),
})
export type UserCreateValues = z.output<typeof userCreateSchema>
export type UserUpdateValues = z.output<typeof userUpdateSchema>

/**
 * 设置密码链接（新建用户的邀请、重置密码）。链接只能使用一次，有效期见 raku.system.password-link.*
 * - mail：邮件发给本人（用户需有邮箱）
 * - link：只在画面上显示这一次，由管理员转交给本人
 */
export const PASSWORD_LINK_DELIVERIES = ['mail', 'link'] as const
export type PasswordLinkDelivery = (typeof PASSWORD_LINK_DELIVERIES)[number]
/** invite：首次设置 / reset：重置 */
export type PasswordLinkPurpose = 'invite' | 'reset'

export interface PasswordLinkResponse {
  delivery: PasswordLinkDelivery
  purpose: PasswordLinkPurpose
  /** link 时的链接；后台未配置 base-url 时为路径（/set-password?token=…） */
  url?: string | null
  /** mail 时的收件地址 */
  email?: string | null
  expiresAt: string
}

/** 打开设置密码链接时显示的内容（本人确认用） */
export interface PasswordLinkInfo {
  username: string
  name: string
  purpose: PasswordLinkPurpose
  expiresAt: string
}

export const passwordSetSchema = z
  .object({
    password: passwordField(),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    error: () => tr('system.password.mismatch'),
  })

export const passwordChangeSchema = z
  .object({
    oldPassword: z.string().min(1, zodMsg('validation.required')),
    newPassword: passwordField(),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, {
    path: ['confirm'],
    error: () => tr('system.password.mismatch'),
  })

const roleBase = {
  name: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(50, zodMsg('validation.maxLength', { count: 50 })),
  description: optionalText(200),
  permissions: z.array(z.string()),
}
export const roleUpdateSchema = z.object({ ...roleBase, version: z.number() })
export const roleCreateSchema = z.object({
  ...roleBase,
  code: z
    .string()
    .trim()
    .regex(
      /^[a-z][a-z0-9_-]*$/,
      zodMsg('validation.input', () => ({ label: tr('system.role.fields.code') })),
    )
    .max(50, zodMsg('validation.maxLength', { count: 50 })),
})
export type RoleCreateValues = z.output<typeof roleCreateSchema>
export type RoleUpdateValues = z.output<typeof roleUpdateSchema>

// ---------- 操作日志 ----------

export interface AuditLog {
  id: string
  action: string
  targetType?: string | null
  targetId?: string | null
  userId?: string | null
  username?: string | null
  success: boolean
  errorCode?: string | null
  ip?: string | null
  durationMs: number
  createdAt: string
}

/** 字段值：普通字段为单个元素，集合字段（如角色的权限）为多个元素 */
export interface FieldChange {
  field: string
  old?: string[] | null
  new?: string[] | null
}

export const AUDIT_OPERATIONS = ['create', 'update', 'delete'] as const
export type AuditOperation = (typeof AUDIT_OPERATIONS)[number]

export interface AuditChange {
  id: string
  logId?: string | null
  entityType: string
  entityId: string
  operation: AuditOperation
  changes: FieldChange[]
  userId?: string | null
  username?: string | null
  createdAt: string
}

export interface AuditLogQuery extends Partial<PageParams> {
  keyword?: string
  action?: string
  targetType?: string
  targetId?: string
  userId?: string
  success?: boolean
  /** yyyy-MM-dd */
  from?: string
  to?: string
  sort?: string
}

// ---------- 后台任务 ----------

export const JOB_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'cancelled'] as const
export type JobStatus = (typeof JOB_STATUSES)[number]

/** 后台任务（导出、导入、定时处理等），后台 raku-system /api/jobs */
export interface Job {
  id: string
  type: string
  /** 任务名称（后台按当前语言翻译） */
  title: string
  status: JobStatus
  /** 0-100 */
  progress: number
  /** 结果说明，如「成功 10 件，失败 2 件」 */
  message?: string | null
  /** 结果文件（导出的文件、导入的错误明细等） */
  resultFile?: FileInfo | null
  errorMessage?: string | null
  attempts: number
  maxAttempts: number
  /** 已请求取消，等待处理结束 */
  cancelRequested: boolean
  /** 提交人；定时任务为空 */
  createdBy?: string | null
  createdByName?: string | null
  createdAt: string
  startedAt?: string | null
  finishedAt?: string | null
}

export interface JobQuery extends PageParams {
  status?: JobStatus
  type?: string
  /** 所有人的任务（需要 system:job:view） */
  all?: boolean
  sort?: string
}

/** 任务中心：自己的未结束件数与最近的任务 */
export interface RecentJobs {
  active: number
  list: Job[]
}

export const isJobActive = (job: Pick<Job, 'status'>) =>
  job.status === 'queued' || job.status === 'running'

// ---------- 通知 ----------

/** 系统内通知（顶栏铃铛），后台 raku-system /api/notifications */
export interface AppNotification {
  id: string
  type: string
  /** 通知的文字（后台按当前语言翻译） */
  title: string
  /** 点击后打开的画面（路由路径，可带查询参数） */
  link?: string | null
  read: boolean
  /** 操作人；系统处理为空 */
  actorName?: string | null
  createdAt: string
}

export interface NotificationQuery extends Partial<PageParams> {
  /** 只查未读 */
  unread?: boolean
}

// ---------- 承认 ----------

/** 申请的状态：承认中 / 差し戻し / 承认 / 却下 / 取下げ */
export const APPROVAL_STATUSES = [
  'pending',
  'returned',
  'approved',
  'rejected',
  'withdrawn',
] as const
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number]

export const APPROVAL_STEP_STATUSES = [
  'waiting',
  'pending',
  'approved',
  'returned',
  'rejected',
  'cancelled',
] as const
export type ApprovalStepStatus = (typeof APPROVAL_STEP_STATUSES)[number]

export const APPROVAL_ACTIONS = [
  'submit',
  'resubmit',
  'approve',
  'return',
  'reject',
  'withdraw',
] as const
export type ApprovalActionType = (typeof APPROVAL_ACTIONS)[number]

/** 申请（一览），后台 raku-system /api/approvals */
export interface ApprovalRequest {
  id: string
  type: string
  /** 申请种类的名称（后台按当前语言翻译） */
  typeName: string
  /** 概要（如对象的名称） */
  summary: string
  status: ApprovalStatus
  /** 第几回（差し戻し后再申请加 1） */
  round: number
  /** 承认中时轮到的步骤 */
  currentStep?: number | null
  stepName?: string | null
  applicantId: string
  applicantName?: string | null
  /** 最后一次提交（再申请）的时刻 */
  submittedAt: string
  completedAt?: string | null
  updatedAt: string
  version: number
}

export interface ApprovalStep {
  stepNo: number
  name: string
  status: ApprovalStepStatus
  /** 指定承认人的姓名（由权限决定的步骤为空） */
  approverNames: string[]
  actedByName?: string | null
  actedAt?: string | null
  comment?: string | null
}

export interface ApprovalActionRecord {
  round: number
  stepNo?: number | null
  stepName?: string | null
  action: ApprovalActionType
  actorName?: string | null
  actedAt: string
  comment?: string | null
}

/** 申请详细 */
export interface ApprovalDetail {
  request: ApprovalRequest
  /** 申请内容（各申请种类的 payload） */
  payload: Record<string, unknown>
  /** 申请时的当前值（对比用） */
  snapshot?: Record<string, unknown> | null
  /** 当前这一回的步骤 */
  steps: ApprovalStep[]
  /** 操作记录（全部回，旧的在前） */
  actions: ApprovalActionRecord[]
  /** 当前用户可以承认、差し戻し、却下 */
  canApprove: boolean
  /** 当前用户（申请人）可以取下げ */
  canWithdraw: boolean
  /** 当前用户（申请人）可以修改后再申请 */
  canResubmit: boolean
}

export interface ApprovalQuery extends Partial<PageParams> {
  type?: string
  status?: ApprovalStatus
  /** 概要或申请人姓名 */
  keyword?: string
}

export interface ApprovalTypeInfo {
  type: string
  name: string
  /** 当前用户可以查看这种申请的全部记录 */
  viewable: boolean
}
