import { z } from 'zod'
import { amountScale, currencyDigits, optionalAmountSchema } from '@sorark/raku/core'
import type { AssertEqual, FileInfo } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { nameSchema } from './dept'
import { optionalId, optionalText } from './employee'
import { MONTH_PATTERN } from './invoice'

/** 明細の種類：交通費・宿泊費・日当（日帰り）・日当（宿泊）。日当は旅費規程の定額 */
export const TRAVEL_LINE_TYPES = ['transport', 'lodging', 'per_diem_day', 'per_diem_stay'] as const
export type TravelLineType = (typeof TRAVEL_LINE_TYPES)[number]
/** 交通手段 */
export const TRANSPORT_MODES = ['train', 'bus', 'taxi', 'shinkansen', 'airplane', 'other'] as const
export type TransportMode = (typeof TRANSPORT_MODES)[number]
export const MAX_TRAVEL_LINES = 200

export type TravelLine = Schemas['TravelLineResponse']
export type TravelRule = Schemas['TravelRuleResponse']

const isPerDiem = (type: string) => type === 'per_diem_day' || type === 'per_diem_stay'
export { isPerDiem }

/**
 * 明細の 1 行。规则与后台 TravelLineRequest・ExpenseService.writeTravel 一致：交通費は交通手段・出発・到着・片道運賃、
 * 宿泊費は金額が必須、日当は金額不要（旅費規程の定額、后台で計算）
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
    if (!isPerDiem(l.type) && !l.amount) required('amount')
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

/** 旅費規程の表单。规则与后台 TravelRuleRequest 一致（日当・上限は空にできる） */
export const travelRuleFormSchema = z.object({
  startMonth: z
    .string(zodMsg('validation.required'))
    .regex(MONTH_PATTERN, zodMsg('validation.required')),
  perDiemDay: optionalAmountSchema(),
  perDiemStay: optionalAmountSchema(),
  lodgingLimit: optionalAmountSchema(),
  note: optionalText(500),
  version: z.number().nullable().optional(),
})
export type TravelRuleFormInput = z.input<typeof travelRuleFormSchema>
export type TravelRuleFormValues = z.output<typeof travelRuleFormSchema>

// 编译期检查：枚举、表单与后台契约一致
export const _travelContract: [
  AssertEqual<TravelLineType, TravelLine['type']>,
  AssertEqual<TransportMode, NonNullable<TravelLine['transport']>>,
  AssertEqual<z.output<typeof travelLineSchema>, Schemas['TravelLineRequest']>,
  AssertEqual<TravelFormValues, Schemas['TravelExpenseRequest']>,
  AssertEqual<TravelRuleFormValues, Schemas['TravelRuleRequest']>,
] = [true, true, true, true, true]
