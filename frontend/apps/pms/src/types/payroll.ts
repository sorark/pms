import { z } from 'zod'
import { amountScale, currencyDigits, type AssertEqual } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { optionalText } from './employee'
import { MONTH_PATTERN } from './invoice'

/** 給与計算の料率・基準（適用開始月から次の設定の前月まで） */
export type PayrollRate = Schemas['PayrollRateResponse']
/** 取り込み済みの源泉徴収税額表 */
export type TaxTable = Schemas['TaxTableResponse']
export type PayrollRun = Schemas['PayrollRunResponse']
export type PayrollRunDetail = Schemas['PayrollRunDetail']
export type PayslipSummary = Schemas['PayslipSummary']
export type Payslip = Schemas['PayslipResponse']
export type PayslipLineItem = Schemas['PayslipLineItem']
export type MyPayslipRow = Schemas['MyPayslipRow']

export const PAYROLL_STATUSES = ['draft', 'confirmed'] as const
export type PayrollStatus = (typeof PAYROLL_STATUSES)[number]
const _status: [AssertEqual<PayrollStatus, PayrollRun['status']>] = [true]
void _status

/** 明細行の種類（計算で作る行。人事が追加する行は OTHER） */
export const PAYSLIP_CODES = [
  'BASE',
  'ALLOWANCE',
  'FIXED_OVERTIME',
  'OVERTIME',
  'ABSENCE',
  'HEALTH',
  'CARE',
  'CHILD',
  'PENSION',
  'EMPLOYMENT',
  'INCOME_TAX',
  'RESIDENT_TAX',
  'YEAR_END',
  'OTHER',
] as const
export type PayslipCode = (typeof PAYSLIP_CODES)[number]
/** 名称を翻訳する行（手当・その他は登録された名称をそのまま表示） */
export const isTranslatedCode = (
  code: string,
): code is Exclude<PayslipCode, 'ALLOWANCE' | 'OTHER'> =>
  (PAYSLIP_CODES as readonly string[]).includes(code) && code !== 'ALLOWANCE' && code !== 'OTHER'

/** 明細の警告 */
export const PAYSLIP_WARNINGS = [
  'worktime_not_approved',
  'tax_table_missing',
  'legal_topup',
  'mid_month',
  'year_end_not_confirmed',
  'year_end_excluded',
  'year_end_runs_draft',
  'year_end_rules_missing',
] as const
export type PayslipWarning = (typeof PAYSLIP_WARNINGS)[number]

const decimal = (
  pattern: RegExp,
  key: 'payroll.rules.rate' | 'payroll.rules.hours' | 'payroll.rules.premium',
) => z.string(zodMsg(key)).trim().regex(pattern, zodMsg(key))
/** 料率（%）：0〜100、小数 3 位まで */
const rateSchema = decimal(/^(100(\.0{1,3})?|\d{1,2}(\.\d{1,3})?)$/, 'payroll.rules.rate')

/** 规则与后台 PayrollRateRequest 一致 */
export const payrollRateFormSchema = z.object({
  startMonth: z
    .string(zodMsg('validation.required'))
    .regex(MONTH_PATTERN, zodMsg('validation.required')),
  healthRate: rateSchema,
  careRate: rateSchema,
  pensionRate: rateSchema,
  childRate: rateSchema,
  employmentRate: rateSchema,
  monthlyHours: decimal(/^\d{1,3}(\.\d{1,2})?$/, 'payroll.rules.hours').refine(
    (v) => Number(v) >= 1 && Number(v) <= 744,
    zodMsg('payroll.rules.hours'),
  ),
  overtimePremium: decimal(/^\d(\.\d{1,2})?$/, 'payroll.rules.premium').refine(
    (v) => Number(v) >= 1,
    zodMsg('payroll.rules.premium'),
  ),
  holidayPremium: decimal(/^\d(\.\d{1,2})?$/, 'payroll.rules.premium').refine(
    (v) => Number(v) >= 1,
    zodMsg('payroll.rules.premium'),
  ),
  note: optionalText(500),
  version: z.number().nullable().optional(),
})
export type PayrollRateFormInput = z.input<typeof payrollRateFormSchema>
export type PayrollRateFormValues = z.output<typeof payrollRateFormSchema>
export const _payrollRateContract: [
  AssertEqual<PayrollRateFormValues, Schemas['PayrollRateRequest']>,
] = [true]

export const payrollRunFormSchema = z.object({
  month: z
    .string(zodMsg('validation.required'))
    .regex(MONTH_PATTERN, zodMsg('validation.required')),
  /** 空 = 翌月 25 日（休日なら前の営業日） */
  payDate: z
    .string()
    .transform((v) => v || null)
    .nullable()
    .optional(),
  note: optionalText(500),
})
export type PayrollRunFormValues = z.output<typeof payrollRunFormSchema>
export const _payrollRunContract: [
  AssertEqual<PayrollRunFormValues, Schemas['PayrollRunCreateRequest']>,
] = [true]

/** 明細行の金額：支給は負も可（欠勤控除など）、控除は 0 以上 */
const signedAmount = z
  .string(zodMsg('validation.required'))
  .trim()
  .regex(/^-?\d{1,13}(\.\d{1,2})?$/, zodMsg('validation.amount'))

/** 明細の修正（行の置き換え）。规则与后台 PayslipUpdateRequest 一致 */
export function payslipFormSchema(currency: string) {
  return z
    .object({
      lines: z
        .array(
          z.object({
            kind: z.enum(['earning', 'deduction']),
            code: z.string().trim().min(1).max(30),
            name: z
              .string()
              .trim()
              .min(1, zodMsg('validation.required'))
              .max(50, zodMsg('validation.maxLength', { count: 50 })),
            amount: signedAmount,
            taxable: z.boolean(),
          }),
        )
        .max(50),
      version: z.number(),
    })
    .superRefine((v, ctx) => {
      const digits = currencyDigits(currency)
      v.lines.forEach((l, i) => {
        if (amountScale(l.amount) > digits)
          ctx.addIssue({
            code: 'custom',
            path: ['lines', i, 'amount'],
            message: tr('validation.amountScale', { currency, count: digits }),
          })
        else if (l.kind === 'deduction' && l.amount.startsWith('-') && l.code !== 'YEAR_END')
          ctx.addIssue({
            code: 'custom',
            path: ['lines', i, 'amount'],
            message: tr('validation.amountMin'),
          })
      })
    })
}
export type PayslipFormValues = z.output<ReturnType<typeof payslipFormSchema>>
export const _payslipContract: [AssertEqual<PayslipFormValues, Schemas['PayslipUpdateRequest']>] = [
  true,
]
