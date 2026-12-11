import { z } from 'zod'
import {
  amountScale,
  amountSchema,
  currencyDigits,
  type AssertEqual,
  type FileInfo,
  type PageParams,
} from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { nameSchema } from './dept'
import { optionalId, optionalText } from './employee'
import {
  MAX_INVOICE_LINES,
  MONTH_PATTERN,
  quantitySchema,
  TAX_CATEGORIES,
  workHoursSchema,
  type TaxCategory,
} from './invoice'
import { ORDER_UNITS } from './order'

export const SUPPLIER_BILL_STATUSES = ['draft', 'confirmed'] as const
export type SupplierBillStatus = (typeof SUPPLIER_BILL_STATUSES)[number]
/** 消費税の端数処理（先方の請求書に合わせる） */
export const TAX_ROUNDINGS = ['down', 'half_up', 'up'] as const
export type TaxRounding = (typeof TAX_ROUNDINGS)[number]
/** 支払状況の絞り込み（open は残高あり = 未払・一部支払） */
export const BILL_PAYMENT_FILTERS = ['open', 'unpaid', 'partial', 'paid'] as const
export type BillPaymentFilter = (typeof BILL_PAYMENT_FILTERS)[number]

/** 仕入・仕入明細・登録候補（与后台 SupplierBillResponse / SupplierBillLineResponse / SupplierBillCandidate 一致） */
export type SupplierBill = Schemas['SupplierBillResponse']
export type SupplierBillLine = Schemas['SupplierBillLineResponse']
export type SupplierBillCandidate = Schemas['SupplierBillCandidate']
export type SupplierBillPayment = Schemas['BillPayment']

/** 仕入明細の 1 行。规则与后台 SupplierBillLineRequest 一致（要員・精算条件は発注明細から后台で写す） */
export const supplierBillLineSchema = z.object({
  id: z.string().nullable().optional(),
  /** 発注明細（発注によらない明細は空） */
  purchaseLineId: optionalId,
  item: nameSchema(100),
  unit: z.enum(ORDER_UNITS),
  unitPrice: amountSchema(),
  quantity: quantitySchema,
  taxCategory: z.enum(TAX_CATEGORIES),
  workHours: workHoursSchema,
  note: optionalText(500),
})

/**
 * 下書きの編集。规则与后台 SupplierBillRequest 一致（発注・対象月は変えられない、金額・消費税は后台で計算）。
 * currency は単価の小数位の検査用（発注の通貨、送信しない）
 */
export const supplierBillFormSchema = z
  .object({
    purchaseOrderId: z.string().min(1, zodMsg('validation.required')),
    billingMonth: z
      .string()
      .min(1, zodMsg('validation.required'))
      .regex(MONTH_PATTERN, zodMsg('invoice.monthFormat')),
    billDate: z.string().min(1, zodMsg('validation.required')),
    supplierInvoiceNo: optionalText(50),
    /** 空は発注の支払条件から后台で計算 */
    dueDate: z
      .string()
      .transform((v) => v || null)
      .nullable()
      .optional(),
    taxRounding: z.enum(TAX_ROUNDINGS).nullable().optional(),
    lines: z
      .array(supplierBillLineSchema)
      .min(1, zodMsg('invoice.linesRequired'))
      .max(MAX_INVOICE_LINES, zodMsg('invoice.linesMax', { count: MAX_INVOICE_LINES })),
    files: z
      .array(z.custom<FileInfo>())
      .max(20, zodMsg('order.filesMax', { count: 20 }))
      .transform((files): string[] | null => files.map((f) => f.id))
      .optional(),
    note: optionalText(1000),
    version: z.number().nullable().optional(),
    currency: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    const digits = v.currency ? currencyDigits(v.currency) : undefined
    v.lines.forEach((l, i) => {
      if (digits !== undefined && amountScale(l.unitPrice) > digits)
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'unitPrice'],
          message: tr('validation.amountScale', { currency: v.currency, count: digits }),
        })
    })
  })
  .transform(({ currency: _currency, ...rest }) => rest)
export type SupplierBillFormInput = z.input<typeof supplierBillFormSchema>
export type SupplierBillFormValues = z.output<typeof supplierBillFormSchema>
export type SupplierBillLineInput = z.input<typeof supplierBillLineSchema>

/** 下書きに戻す：理由は必須（登録した人に通知される）。规则与后台 SupplierBillReopenRequest 一致 */
export const supplierBillReopenSchema = z.object({
  version: z.number(),
  reason: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(500, zodMsg('validation.maxLength', { count: 500 })),
})
export type SupplierBillReopenValues = z.output<typeof supplierBillReopenSchema>

// 编译期检查：枚举、表单与后台契约一致
export const _supplierBillContract: [
  AssertEqual<SupplierBillStatus, SupplierBill['status']>,
  AssertEqual<TaxRounding, SupplierBill['taxRounding']>,
  AssertEqual<TaxCategory, SupplierBillLine['taxCategory']>,
  AssertEqual<SupplierBillFormValues['lines'][number], Schemas['SupplierBillLineRequest']>,
  AssertEqual<SupplierBillFormValues, Schemas['SupplierBillRequest']>,
  AssertEqual<SupplierBillReopenValues, Schemas['SupplierBillReopenRequest']>,
] = [true, true, true, true, true, true]

export interface SupplierBillQuery extends Partial<PageParams> {
  /** 仕入番号、先方請求番号、発注番号・件名、仕入先 */
  keyword?: string
  /** 対象月 yyyy-MM */
  month?: string
  partnerId?: string
  purchaseOrderId?: string
  deptId?: string
  status?: SupplierBillStatus
  /** 支払状況 unpaid / partial / paid、open は残高あり（いずれも確定した仕入のみ） */
  paymentStatus?: BillPaymentFilter
  /** 支払予定日（以前）yyyy-MM-dd */
  dueTo?: string
  /** 排序 field.asc | field.desc，默认対象月の降順 */
  sort?: string
}
