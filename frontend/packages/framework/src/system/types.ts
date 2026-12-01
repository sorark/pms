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

export interface SysUser extends AuditFields {
  id: string
  username: string
  name: string
  email?: string | null
  phone?: string | null
  deptId?: string | null
  roleIds: string[]
  status: UserStatus
  /** 登录失败过多被临时锁定 */
  locked: boolean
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

export interface Dept extends AuditFields {
  id: string
  parentId?: string | null
  name: string
  sort: number
  version: number
}

export interface PermissionGroup {
  code: string
  label: string
  permissions: { code: string; label: string }[]
}

export interface UserQuery extends Partial<PageParams> {
  keyword?: string
  status?: UserStatus
  deptId?: string
  roleId?: string
  sort?: string
}

/** 下拉框“无”选项的值（Radix Select 不支持空字符串） */
export const NONE = '__none__'
const noneToNull = (v?: string) => (v && v !== NONE ? v : null)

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
  deptId: z.string().optional().transform(noneToNull),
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
  password: passwordField(),
})
export type UserCreateValues = z.output<typeof userCreateSchema>
export type UserUpdateValues = z.output<typeof userUpdateSchema>

export const passwordResetSchema = z.object({
  password: passwordField(),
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

export const deptSchema = z.object({
  parentId: z.string().optional().transform(noneToNull),
  name: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(50, zodMsg('validation.maxLength', { count: 50 })),
  sort: z.coerce.number().int(),
  /** 编辑时为读取时的 version（乐观锁），新建时不传 */
  version: z.number().optional(),
})
export type DeptValues = z.output<typeof deptSchema>

/** 部门扁平列表 → 按树的先序排列，并带上层级，用于缩进显示和下拉选项 */
export function flattenDeptTree(depts: Dept[]): (Dept & { depth: number })[] {
  const children = new Map<string | null, Dept[]>()
  for (const d of depts) {
    const key = d.parentId ?? null
    children.set(key, [...(children.get(key) ?? []), d])
  }
  const out: (Dept & { depth: number })[] = []
  const walk = (parent: string | null, depth: number) => {
    for (const d of (children.get(parent) ?? []).sort(
      (a, b) => a.sort - b.sort || a.name.localeCompare(b.name),
    )) {
      out.push({ ...d, depth })
      walk(d.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}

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
