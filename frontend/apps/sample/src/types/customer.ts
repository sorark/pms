import { z } from 'zod'
import type { Schemas } from '@/api'
import { tr, zodMsg } from '@sorark/raku/i18n'
import {
  optionalAmountSchema,
  refineAmountScale,
  type AssertEqual,
  type PageParams,
} from '@sorark/raku/core'

export const CUSTOMER_LEVELS = ['key', 'normal', 'potential'] as const
export const CUSTOMER_STATUSES = ['active', 'inactive'] as const

export type CustomerLevel = (typeof CUSTOMER_LEVELS)[number]
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number]

/** 客户（与后台 CustomerResponse 一致，由 OpenAPI 生成） */
export type Customer = Schemas['CustomerResponse']
/** 发送邮件（附件为文件 ID） */
export type CustomerMailRequest = Schemas['CustomerMailRequest']

/** 客户的联系人（与后台 CustomerContact 一致） */
export type CustomerContact = Schemas['CustomerContact']

/** 可空的文字：空字符串提交为 null */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, zodMsg('validation.maxLength', { count: max }))
    .transform((v) => v || null)
    .nullable()
    .optional()

/** 联系人（表单中的明细行）：规则与后台 CustomerContact 一致，错误显示在该行的单元格下 */
export const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(50, zodMsg('validation.maxLength', { count: 50 })),
  title: optionalText(50),
  phone: optionalText(30),
  email: z
    .string()
    .trim()
    .refine((v) => !v || z.email().safeParse(v).success, zodMsg('validation.email'))
    .transform((v) => v || null)
    .nullable()
    .optional(),
})

/** 新增/编辑表单 schema：前端校验 + 类型推导共用 */
export const customerFormSchema = z
  .object({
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
    /** 信用额度：字符串金额，可空 */
    creditLimit: optionalAmountSchema(),
    /** 币种：只启用一种时表单不显示，提交默认币种；省略时后台也取默认币种 */
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable()
      .optional(),
    /** 联系人（明细行，最多 20 人） */
    contacts: z
      .array(contactSchema)
      .max(20, zodMsg('customer.contactsMax', { count: 20 }))
      .nullable()
      .optional(),
    /** 编辑时为读取时的 version（乐观锁），新建时不传 */
    version: z.number().nullable().optional(),
  })
  // 金额的小数位按币种校验（JPY 不能有小数）
  .superRefine(refineAmountScale('creditLimit', 'currency'))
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
