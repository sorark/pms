import { z } from 'zod'
import {
  amountScale,
  amountSchema,
  currencyDigits,
  type AssertEqual,
  type PageParams,
} from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { nameSchema } from './dept'
import { optionalId, optionalText } from './employee'
import { ORDER_UNITS } from './order'

export const INVOICE_STATUSES = ['draft', 'issued', 'cancelled'] as const
export const TAX_CATEGORIES = ['standard', 'reduced', 'exempt'] as const
/** 確定した請求書の入金状況 */
export const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid'] as const
/** 一覧の入金状況の絞り込み（期限超過は支払期限を過ぎて残高があるもの、未結清は残高があるもの） */
export const PAYMENT_FILTERS = [...PAYMENT_STATUSES, 'overdue', 'outstanding'] as const
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number]
export type TaxCategory = (typeof TAX_CATEGORIES)[number]
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]
export type PaymentFilter = (typeof PAYMENT_FILTERS)[number]

/** 請求書・請求明細（与后台 InvoiceResponse / InvoiceLineResponse 一致） */
export type Invoice = Schemas['InvoiceResponse']
export type InvoiceLine = Schemas['InvoiceLineResponse']
/** 受注から一括作成の候補 */
export type InvoiceCandidate = Schemas['CandidateResponse']
/** 受注の請求状況 */
export type OrderBilling = Schemas['OrderBillingResponse']

/** 明細の上限（后台 @Size(max = 100)） */
export const MAX_INVOICE_LINES = 100

/** 対象月 yyyy-MM */
export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

const toNumberText = (v: string) => v.normalize('NFKC').replaceAll(',', '').trim()

/** 数量：0 以上（実績を後から入力する行は 0 のまま下書きにできる）、整数 7 桁・小数 2 桁まで */
export const quantitySchema = z
  .string()
  .overwrite(toNumberText)
  .min(1, zodMsg('validation.required'))
  .regex(/^\d{1,7}(\.\d{1,2})?$/, zodMsg('invoice.quantityFormat'))

/** 稼働時間：0〜999.99、小数 2 桁まで。空は null */
export const workHoursSchema = z
  .string()
  .overwrite(toNumberText)
  .refine((v) => !v || /^\d{1,3}(\.\d{1,2})?$/.test(v), zodMsg('invoice.workHoursFormat'))
  .transform((v) => v || null)
  .nullable()
  .optional()

/** 請求明細の 1 行。规则与后台 InvoiceLineRequest 一致 */
export const invoiceLineSchema = z.object({
  id: z.string().nullable().optional(),
  /** 受注明細（受注によらない明細は空） */
  orderLineId: optionalId,
  item: nameSchema(100),
  unit: z.enum(ORDER_UNITS),
  unitPrice: amountSchema(),
  quantity: quantitySchema,
  taxCategory: z.enum(TAX_CATEGORIES),
  workHours: workHoursSchema,
  note: optionalText(500),
})

/** 下書きの新建 / 编辑。规则与后台 InvoiceRequest 一致（番号は確定時に採番、金額・消費税は后台で計算） */
export const invoiceFormSchema = z
  .object({
    partnerId: z.string().min(1, zodMsg('validation.required')),
    contactId: optionalId,
    orderId: optionalId,
    title: nameSchema(200),
    billingMonth: z
      .string()
      .min(1, zodMsg('validation.required'))
      .regex(MONTH_PATTERN, zodMsg('invoice.monthFormat')),
    invoiceDate: z.string().min(1, zodMsg('validation.required')),
    /** 空は取引先の支払条件から后台で計算 */
    dueDate: z
      .string()
      .transform((v) => v || null)
      .nullable()
      .optional(),
    /** 只启用一种币种时不显示，提交为空（后台取默认币种）；受注から作るときは受注の通貨 */
    currency: z
      .string()
      .transform((v) => v || null)
      .nullable()
      .optional(),
    lines: z
      .array(invoiceLineSchema)
      .min(1, zodMsg('invoice.linesRequired'))
      .max(MAX_INVOICE_LINES, zodMsg('invoice.linesMax', { count: MAX_INVOICE_LINES })),
    note: optionalText(1000),
    version: z.number().nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.dueDate && v.invoiceDate && v.dueDate < v.invoiceDate)
      ctx.addIssue({ code: 'custom', path: ['dueDate'], message: tr('invoice.dueBeforeDate') })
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
export type InvoiceFormInput = z.input<typeof invoiceFormSchema>
export type InvoiceFormValues = z.output<typeof invoiceFormSchema>
export type InvoiceLineInput = z.input<typeof invoiceLineSchema>

/** 取消：理由は必須（営業担当に通知される）。规则与后台 InvoiceCancelRequest 一致 */
export const invoiceCancelSchema = z.object({
  version: z.number(),
  reason: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(500, zodMsg('validation.maxLength', { count: 500 })),
})
export type InvoiceCancelValues = z.output<typeof invoiceCancelSchema>

/** 確定申請（後台 InvoiceIssueApproval）の申請内容 */
export interface IssuePayload {
  invoiceId: string
  /** 申請時の請求書の版本号 */
  invoiceVersion: number
}
export const INVOICE_ISSUE_TYPE = 'invoice.issue'

// 编译期检查：枚举、表单与后台契约一致
export const _invoiceContract: [
  AssertEqual<InvoiceStatus, Invoice['status']>,
  AssertEqual<TaxCategory, InvoiceLine['taxCategory']>,
  AssertEqual<PaymentStatus, NonNullable<Invoice['paymentStatus']>>,
  AssertEqual<InvoiceFormValues['lines'][number], Schemas['InvoiceLineRequest']>,
  AssertEqual<InvoiceFormValues, Schemas['InvoiceRequest']>,
  AssertEqual<InvoiceCancelValues, Schemas['InvoiceCancelRequest']>,
] = [true, true, true, true, true, true]

export interface InvoiceQuery extends Partial<PageParams> {
  /** AI 条件：ai 视图上的 SQL 条件式（AI 筛选生成，后台以用户的权限只读执行） */
  aiWhere?: string
  /** 請求番号、件名、顧客名、受注番号 */
  keyword?: string
  /** 対象月 yyyy-MM */
  month?: string
  partnerId?: string
  orderId?: string
  status?: InvoiceStatus
  /** 入金状況（確定した請求書のみ） */
  payment?: PaymentFilter
  /** 排序 field.asc | field.desc，默认対象月の降順 */
  sort?: string
}
