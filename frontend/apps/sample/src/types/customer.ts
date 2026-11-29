import { z } from 'zod'
import type { Schemas } from '@/api'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { AssertEqual, PageParams } from '@sorark/raku/core'

export const CUSTOMER_LEVELS = ['key', 'normal', 'potential'] as const
export const CUSTOMER_STATUSES = ['active', 'inactive'] as const

export type CustomerLevel = (typeof CUSTOMER_LEVELS)[number]
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number]

/** 客户（与后台 CustomerResponse 一致，由 OpenAPI 生成） */
export type Customer = Schemas['CustomerResponse']

/** 新增/编辑表单 schema：前端校验 + 类型推导共用 */
export const customerFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, zodMsg('validation.minLength', { count: 2 }))
    .max(20, zodMsg('validation.maxLength', { count: 20 })),
  email: z
    .string()
    .trim()
    .pipe(z.email(zodMsg('validation.email'))),
  level: z.enum(
    CUSTOMER_LEVELS,
    zodMsg('validation.select', () => ({ label: tr('customer.fields.level') })),
  ),
  status: z.enum(CUSTOMER_STATUSES),
  /** 编辑时为读取时的 version（乐观锁），新建时不传 */
  version: z.number().nullable().optional(),
})
export type CustomerFormValues = z.infer<typeof customerFormSchema>

// 编译期检查：前端枚举常量、表单字段与后台契约保持一致，后台改动后这里会报错
export const _contractCheck: [
  AssertEqual<CustomerLevel, Customer['level']>,
  AssertEqual<CustomerStatus, Customer['status']>,
  AssertEqual<CustomerFormValues, Schemas['CustomerRequest']>,
] = [true, true, true]

export interface CustomerQuery extends Partial<PageParams> {
  keyword?: string
  level?: CustomerLevel
  status?: CustomerStatus
  /** 排序，格式 field.asc | field.desc */
  sort?: string
}
