import { z } from 'zod'
import {
  amountScale,
  amountSchema,
  currencyDigits,
  optionalAmountSchema,
  type AssertEqual,
  type PageParams,
} from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { optionalText } from './employee'

export const PAYMENT_METHODS = ['transfer', 'other'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

/** 入金・消込（与后台 PaymentResponse / AllocationResponse 一致） */
export type Payment = Schemas['PaymentResponse']
export type PaymentAllocation = Schemas['AllocationResponse']
/** 消込できる請求書 */
export type OpenInvoice = Schemas['OpenInvoiceResponse']

/** 消込の上限（后台 @Size(max = 100)） */
export const MAX_ALLOCATIONS = 100

/** 消込の 1 行：消込額（0 以上）と振込手数料（空は 0） */
export const allocationSchema = z.object({
  invoiceId: z.string(zodMsg('validation.required')).min(1, zodMsg('validation.required')),
  amount: amountSchema(),
  fee: optionalAmountSchema(),
})

/** 入金の新建 / 编辑。规则与后台 PaymentRequest 一致（残高・入金額を超えないことは后台で検査） */
export const paymentFormSchema = z
  .object({
    partnerId: z.string(zodMsg('validation.required')).min(1, zodMsg('validation.required')),
    paymentDate: z.string().min(1, zodMsg('validation.required')),
    amount: amountSchema().refine((v) => !/^0+(\.0+)?$/.test(v), zodMsg('validation.amountMin')),
    /** 只启用一种币种时不显示，提交为空（后台取默认币种） */
    currency: z
      .string()
      .transform((v) => v || null)
      .nullable()
      .optional(),
    method: z.enum(PAYMENT_METHODS),
    note: optionalText(500),
    allocations: z
      .array(allocationSchema)
      .max(MAX_ALLOCATIONS, zodMsg('payment.allocationsMax', { count: MAX_ALLOCATIONS })),
    version: z.number().nullable().optional(),
  })
  .superRefine((v, ctx) => {
    const digits = v.currency ? currencyDigits(v.currency) : undefined
    if (digits === undefined) return
    const check = (value: string | null | undefined, path: (string | number)[]) => {
      if (value && amountScale(value) > digits)
        ctx.addIssue({
          code: 'custom',
          path,
          message: tr('validation.amountScale', { currency: v.currency, count: digits }),
        })
    }
    check(v.amount, ['amount'])
    v.allocations.forEach((a, i) => {
      check(a.amount, ['allocations', i, 'amount'])
      check(a.fee, ['allocations', i, 'fee'])
    })
  })
export type PaymentFormInput = z.input<typeof paymentFormSchema>
export type PaymentFormValues = z.output<typeof paymentFormSchema>
export type AllocationInput = z.input<typeof allocationSchema>

// 编译期检查：枚举、表单与后台契约一致
export const _paymentContract: [
  AssertEqual<PaymentMethod, Payment['method']>,
  AssertEqual<PaymentFormValues['allocations'][number], Schemas['AllocationRequest']>,
  AssertEqual<PaymentFormValues, Schemas['PaymentRequest']>,
] = [true, true, true]

export interface PaymentQuery extends Partial<PageParams> {
  /** AI 条件：ai 视图上的 SQL 条件式（AI 筛选生成，后台以用户的权限只读执行） */
  aiWhere?: string
  /** 顧客名・カナ・略称、備考 */
  keyword?: string
  partnerId?: string
  /** 入金日の範囲 yyyy-MM-dd */
  from?: string
  to?: string
  /** 未消込額がある入金のみ */
  unallocated?: boolean
  /** 排序 field.asc | field.desc，默认入金日の降順 */
  sort?: string
}
