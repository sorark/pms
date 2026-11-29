import { z } from 'zod'
import type { Schemas } from '@/api'
import { tr, zodMsg } from '@raku/framework/i18n'
import type { AssertEqual, PageParams } from '@raku/framework/core'

export const USER_ROLES = ['admin', 'editor', 'viewer'] as const
export const USER_STATUSES = ['active', 'disabled'] as const

export type UserRole = (typeof USER_ROLES)[number]
export type UserStatus = (typeof USER_STATUSES)[number]

/** 用户（与后台 UserResponse 一致，由 OpenAPI 生成） */
export type User = Schemas['UserResponse']

/** 新增/编辑表单 schema：前端校验 + 类型推导共用 */
export const userFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, zodMsg('validation.minLength', { count: 2 }))
    .max(20, zodMsg('validation.maxLength', { count: 20 })),
  email: z
    .string()
    .trim()
    .pipe(z.email(zodMsg('validation.email'))),
  role: z.enum(
    USER_ROLES,
    zodMsg('validation.select', () => ({ label: tr('user.fields.role') })),
  ),
  status: z.enum(USER_STATUSES),
})
export type UserFormValues = z.infer<typeof userFormSchema>

// 编译期检查：前端枚举常量、表单字段与后台契约保持一致，后台改动后这里会报错
export const _contractCheck: [
  AssertEqual<UserRole, User['role']>,
  AssertEqual<UserStatus, User['status']>,
  AssertEqual<UserFormValues, Schemas['UserRequest']>,
] = [true, true, true]

export interface UserQuery extends Partial<PageParams> {
  keyword?: string
  role?: UserRole
  status?: UserStatus
  /** 排序，格式 field.asc | field.desc */
  sort?: string
}
