import { z } from 'zod'
import type { Schemas } from '@/api'
import { zodMsg } from '@sorark/raku/i18n'
import { optionalAmountSchema, refineAmountScale, type AssertEqual } from '@sorark/raku/core'

/**
 * 信用額度変更申請（承认机制的示例）的申请内容（与后台 CreditLimitChange 一致）。
 * 以 JSON 保存在申请中，接口上是 ApprovalDetail.payload（OpenAPI 中没有具体类型）
 */
export interface CreditLimitChange {
  customerId: string
  /** 变更后的信用额度；null 表示取消额度 */
  creditLimit: string | null
  currency: string
  reason: string
}

/** 申请时的当前值（与后台 CreditLimitSnapshot 一致），ApprovalDetail.snapshot */
export interface CreditLimitSnapshot {
  name: string
  creditLimit: string | null
  currency: string
}

/** 申请 / 再申请表单 */
export const creditLimitFormSchema = z
  .object({
    /** 变更后的信用额度；为空表示取消额度 */
    creditLimit: optionalAmountSchema(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .nullable()
      .optional(),
    reason: z
      .string()
      .trim()
      .min(1, zodMsg('validation.required'))
      .max(500, zodMsg('validation.maxLength', { count: 500 })),
  })
  .superRefine(refineAmountScale('creditLimit', 'currency'))
export type CreditLimitFormValues = z.infer<typeof creditLimitFormSchema>

export type CreditLimitApplyRequest = Schemas['CreditLimitApplyRequest']
export type CreditLimitResubmitRequest = Schemas['CreditLimitResubmitRequest']

// 编译期检查：表单与后台的请求一致（creditLimit 为空时不发送）
export const _contractCheck: [
  AssertEqual<keyof CreditLimitApplyRequest, 'customerId' | keyof CreditLimitFormValues>,
  AssertEqual<keyof CreditLimitResubmitRequest, 'version' | keyof CreditLimitFormValues>,
] = [true, true]
