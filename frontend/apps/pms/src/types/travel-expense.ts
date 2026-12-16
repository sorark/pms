import { z } from 'zod'
import { amountScale, currencyDigits, optionalAmountSchema } from '@sorark/raku/core'
import type { AssertEqual, FileInfo } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { nameSchema } from './dept'
import { optionalId, optionalText } from './employee'
import { MONTH_PATTERN } from './invoice'

/** 明細の種類：交通費・宿泊費 */
export const TRAVEL_LINE_TYPES = ['transport', 'lodging'] as const
export type TravelLineType = (typeof TRAVEL_LINE_TYPES)[number]
/** 交通手段 */
export const TRANSPORT_MODES = ['train', 'bus', 'taxi', 'shinkansen', 'airplane', 'other'] as const
export type TransportMode = (typeof TRANSPORT_MODES)[number]
export const MAX_TRAVEL_LINES = 200

export type TravelLine = Schemas['TravelLineResponse']

/**
 * 明細の 1 行。规则与后台 TravelLineRequest・ExpenseService.writeTravel 一致：交通費は交通手段・出発・到着・片道運賃、
 * 宿泊費は金額が必須
 */
export const travelLineSchema = z
  .object({
    lineDate: z.string().min(1, zodMsg('validation.required')),
    type: z.enum(
      TRAVEL_LINE_TYPES,
      zodMsg('validation.select', () => ({ label: tr('travel.line.type') })),
    ),
    transport: z
      .union([z.enum(TRANSPORT_MODES), z.literal('')])
      .transform((v) => v || null)
      .nullable()
      .optional(),
    fromPlace: optionalText(100),
    toPlace: optionalText(100),
    roundTrip: z.boolean().nullable().optional(),
    amount: optionalAmountSchema().refine(
      (v) => !v || !/^0*(\.0*)?$/.test(v),
      zodMsg('expense.amountPositive'),
    ),
    purpose: nameSchema(200),
    note: optionalText(200),
    orderId: optionalId,
    projectId: optionalId,
  })
  .superRefine((l, ctx) => {
    const required = (path: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message: tr('validation.required') })
    if (l.type === 'transport') {
      if (!l.transport) required('transport')
      if (!l.fromPlace) required('fromPlace')
      if (!l.toPlace) required('toPlace')
    }
    if (!l.amount) required('amount')
  })

/** 新建 / 编辑表单。规则与后台 TravelExpenseRequest 一致（対象月は新建後に変えられない、金額は后台で計算） */
export const travelFormSchema = z
  .object({
    month: z
      .string(zodMsg('validation.required'))
      .regex(MONTH_PATTERN, zodMsg('validation.required')),
    note: optionalText(500),
    lines: z
      .array(travelLineSchema)
      .min(1, zodMsg('expense.linesRequired'))
      .max(MAX_TRAVEL_LINES, zodMsg('expense.linesMax', { count: MAX_TRAVEL_LINES })),
    files: z
      .array(z.custom<FileInfo>())
      .max(20, zodMsg('order.filesMax', { count: 20 }))
      .transform((files): string[] | null => files.map((f) => f.id))
      .optional(),
    version: z.number().nullable().optional(),
  })
  .superRefine((v, ctx) => {
    v.lines.forEach((l, i) => {
      // 対象月内の日付
      if (l.lineDate && v.month && !l.lineDate.startsWith(`${v.month}-`))
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'lineDate'],
          message: tr('travel.lineMonth'),
        })
    })
  })
export type TravelFormInput = z.input<typeof travelFormSchema>
export type TravelFormValues = z.output<typeof travelFormSchema>
export type TravelLineInput = z.input<typeof travelLineSchema>

/** 金額の小数位（既定の通貨）。currency を受け取って検査する schema を作る */
export const travelFormSchemaFor = (currency: string) =>
  travelFormSchema.superRefine((v, ctx) => {
    const digits = currencyDigits(currency)
    v.lines.forEach((l, i) => {
      if (l.amount && amountScale(l.amount) > digits)
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'amount'],
          message: tr('validation.amountScale', { currency, count: digits }),
        })
    })
  })

// 编译期检查：枚举、表单与后台契约一致
export const _travelContract: [
  AssertEqual<TravelLineType, TravelLine['type']>,
  AssertEqual<TransportMode, NonNullable<TravelLine['transport']>>,
  AssertEqual<z.output<typeof travelLineSchema>, Schemas['TravelLineRequest']>,
  AssertEqual<TravelFormValues, Schemas['TravelExpenseRequest']>,
] = [true, true, true, true]
