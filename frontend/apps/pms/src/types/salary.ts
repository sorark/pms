import { z } from 'zod'
import {
  amountScale,
  amountSchema,
  currencyDigits,
  optionalAmountSchema,
  refineAmountScale,
  type AssertEqual,
} from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { optionalText } from './employee'
import { MONTH_PATTERN } from './invoice'

/** 給与マスタ（適用開始月から次の設定の前月まで、endMonth） */
export type Salary = Schemas['SalaryResponse']
export type SalaryAllowanceItem = Schemas['AllowanceItem']
/** 住民税（特別徴収税額通知書、年度 = 6 月〜翌年 5 月） */
export type ResidentTax = Schemas['ResidentTaxResponse']
/** 給与一覧の行（設定がない社員は金額が null） */
export type SalaryListRow = Schemas['SalaryListRow']

/** 源泉徴収税額表の欄：甲欄 / 乙欄 */
export const TAX_COLUMNS = ['ko', 'otsu'] as const
export type TaxColumn = (typeof TAX_COLUMNS)[number]
const _taxColumn: [AssertEqual<TaxColumn, Schemas['SalaryResponse']['taxColumn']>] = [true]
void _taxColumn

/** 200.00 → 200、187.50 → 187.5 */
export const hoursText = (h: string) => String(Number(h))

export interface SalaryListQuery {
  page?: number
  pageSize?: number
  /** 対象月（yyyy-MM、省略時は今月） */
  month?: string
  keyword?: string
  deptId?: string
  type?: string
}

const allowanceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(50, zodMsg('validation.maxLength', { count: 50 })),
  amount: amountSchema(),
  taxable: z.boolean(),
  overtimeBase: z.boolean(),
})

/** 规则与后台 SalaryRequest 一致（金额的小数位、固定残業の両方指定・管理監督者とは併用不可、社会保険加入時の標準報酬月額） */
export const salaryFormSchema = z
  .object({
    startMonth: z
      .string(zodMsg('validation.required'))
      .regex(MONTH_PATTERN, zodMsg('validation.required')),
    baseSalary: amountSchema(),
    currency: z.string().nullable().optional(),
    allowances: z.array(allowanceSchema).max(20),
    includedHours: optionalAmountSchema(),
    fixedOvertimePay: optionalAmountSchema(),
    managerial: z.boolean().nullable().optional(),
    socialInsurance: z.boolean(),
    healthStandard: optionalAmountSchema(),
    pensionStandard: optionalAmountSchema(),
    employmentInsurance: z.boolean(),
    taxColumn: z.enum(TAX_COLUMNS, zodMsg('validation.required')),
    dependents: z.coerce
      .number<string | number>(zodMsg('salary.rules.dependents'))
      .int(zodMsg('salary.rules.dependents'))
      .min(0, zodMsg('salary.rules.dependents'))
      .max(20, zodMsg('salary.rules.dependents')),
    note: optionalText(500),
    version: z.number().nullable().optional(),
  })
  .superRefine(refineAmountScale('baseSalary', 'currency'))
  .superRefine(refineAmountScale('fixedOvertimePay', 'currency'))
  .superRefine(refineAmountScale('healthStandard', 'currency'))
  .superRefine(refineAmountScale('pensionStandard', 'currency'))
  .superRefine((v, ctx) => {
    // 手当の金額の小数位（通貨が空のときは后台で既定の通貨として検査）
    const digits = v.currency ? currencyDigits(v.currency) : undefined
    v.allowances.forEach((a, i) => {
      if (digits !== undefined && a.amount && amountScale(a.amount) > digits)
        ctx.addIssue({
          code: 'custom',
          path: ['allowances', i, 'amount'],
          message: tr('validation.amountScale', { currency: v.currency, count: digits }),
        })
    })
    if ((v.includedHours == null) !== (v.fixedOvertimePay == null))
      ctx.addIssue({
        code: 'custom',
        message: tr('salary.fixedOvertimeIncomplete'),
        path: [v.includedHours == null ? 'includedHours' : 'fixedOvertimePay'],
      })
    if (v.managerial && v.fixedOvertimePay != null)
      ctx.addIssue({
        code: 'custom',
        message: tr('salary.managerialFixedOvertime'),
        path: ['fixedOvertimePay'],
      })
    if (v.socialInsurance) {
      for (const key of ['healthStandard', 'pensionStandard'] as const)
        if (v[key] == null)
          ctx.addIssue({ code: 'custom', message: tr('validation.required'), path: [key] })
    }
  })

export type SalaryFormInput = z.input<typeof salaryFormSchema>
export type SalaryFormValues = z.output<typeof salaryFormSchema>

export const _salaryContract: [AssertEqual<SalaryFormValues, Schemas['SalaryRequest']>] = [true]

export const residentTaxFormSchema = z
  .object({
    fiscalYear: z.coerce
      .number<string | number>(zodMsg('salary.rules.fiscalYear'))
      .int(zodMsg('salary.rules.fiscalYear'))
      .min(2000, zodMsg('salary.rules.fiscalYear'))
      .max(2100, zodMsg('salary.rules.fiscalYear')),
    juneAmount: amountSchema(),
    monthlyAmount: amountSchema(),
    currency: z.string().nullable().optional(),
    note: optionalText(500),
    version: z.number().nullable().optional(),
  })
  .superRefine(refineAmountScale('juneAmount', 'currency'))
  .superRefine(refineAmountScale('monthlyAmount', 'currency'))

export type ResidentTaxFormInput = z.input<typeof residentTaxFormSchema>
export type ResidentTaxFormValues = z.output<typeof residentTaxFormSchema>

export const _residentTaxContract: [
  AssertEqual<ResidentTaxFormValues, Schemas['ResidentTaxRequest']>,
] = [true]
