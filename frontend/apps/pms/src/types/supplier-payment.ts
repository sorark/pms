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
import { PAYMENT_METHODS, type PaymentMethod } from './payment'

/** 支払（協力会社への支払）・消込・消込できる仕入（与后台 SupplierPaymentResponse 等一致） */
export type SupplierPayment = Schemas['SupplierPaymentResponse']
export type SupplierAllocation = Schemas['SupplierAllocationResponse']
export type OpenBill = Schemas['OpenBillResponse']

/** 消込の上限（后台 @Size(max = 100)） */
export const MAX_SUPPLIER_ALLOCATIONS = 100
/** 一括支払登録の上限（后台 @Size(max = 200)） */
export const MAX_BATCH_BILLS = 200
/** 全銀データに一度に出力できる件数（后台 ZenginService.MAX） */
export const MAX_ZENGIN = 1000

/** 消込の 1 行：消込額（振り込む額、0 以上）と振込手数料（先方負担で差し引く額、空は 0） */
export const supplierAllocationSchema = z.object({
  billId: z.string(zodMsg('validation.required')).min(1, zodMsg('validation.required')),
  amount: amountSchema(),
  fee: optionalAmountSchema(),
})

/** 支払の新建 / 编辑。规则与后台 SupplierPaymentRequest 一致（残高を超えないことは后台で検査）。支払額は消込額の合計 */
export const supplierPaymentFormSchema = z
  .object({
    partnerId: z.string(zodMsg('validation.required')).min(1, zodMsg('validation.required')),
    paymentDate: z.string().min(1, zodMsg('validation.required')),
    /** 只启用一种币种时不显示，提交为空（后台取默认币种） */
    currency: z
      .string()
      .transform((v) => v || null)
      .nullable()
      .optional(),
    method: z.enum(PAYMENT_METHODS),
    note: optionalText(500),
    allocations: z
      .array(supplierAllocationSchema)
      .min(1, zodMsg('supplierPayment.allocationsRequired'))
      .max(
        MAX_SUPPLIER_ALLOCATIONS,
        zodMsg('payment.allocationsMax', { count: MAX_SUPPLIER_ALLOCATIONS }),
      ),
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
    v.allocations.forEach((a, i) => {
      check(a.amount, ['allocations', i, 'amount'])
      check(a.fee, ['allocations', i, 'fee'])
    })
  })
export type SupplierPaymentFormInput = z.input<typeof supplierPaymentFormSchema>
export type SupplierPaymentFormValues = z.output<typeof supplierPaymentFormSchema>

/** 一括支払登録：支払日 */
export const supplierPaymentBatchSchema = z.object({
  paymentDate: z.string().min(1, zodMsg('validation.required')),
})
export type SupplierPaymentBatchValues = z.output<typeof supplierPaymentBatchSchema>

// 编译期检查：枚举、表单与后台契约一致
export const _supplierPaymentContract: [
  AssertEqual<PaymentMethod, SupplierPayment['method']>,
  AssertEqual<
    SupplierPaymentFormValues['allocations'][number],
    Schemas['SupplierAllocationRequest']
  >,
  AssertEqual<SupplierPaymentFormValues, Schemas['SupplierPaymentRequest']>,
  AssertEqual<
    SupplierPaymentBatchValues['paymentDate'],
    Schemas['SupplierPaymentBatchRequest']['paymentDate']
  >,
] = [true, true, true, true]

export interface SupplierPaymentQuery extends Partial<PageParams> {
  /** 仕入先名・カナ・略称、備考 */
  keyword?: string
  partnerId?: string
  /** 支払日の範囲 yyyy-MM-dd */
  from?: string
  to?: string
  method?: PaymentMethod
  /** 排序 field.asc | field.desc，默认支払日の降順 */
  sort?: string
}
