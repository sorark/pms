import { z } from 'zod'
import {
  amountScale,
  optionalAmountSchema,
  type AssertEqual,
  type FileInfo,
} from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { optionalText } from './employee'

/** 年末調整の申告（社員 × 年）。id が空のときはまだ保存されていない */
export type YearEnd = Schemas['YearEndResponse']
export type YearEndDependent = Schemas['DependentResponse']
export type YearEndRow = Schemas['YearEndRow']
/** 承認申請の内容（后台 YearEndPayload） */
export interface YearEndPayload {
  declarationId: string
  version: number
}

/** 承認申請の種類（后台 YearEndApproval.TYPE） */
export const YEAR_END_APPROVAL_TYPE = 'yearend.declaration'

/** 申告の状態：未提出 / 承認中 / 差し戻し / 確定 */
export const YEAR_END_STATES = ['open', 'pending', 'returned', 'confirmed'] as const
export type YearEndState = (typeof YEAR_END_STATES)[number]
/** 障害者：なし / 一般 / 特別 / 同居特別（同居特別は扶養親族だけ） */
export const DISABILITIES = ['none', 'general', 'special', 'special_cohabiting'] as const
export const SELF_DISABILITIES = ['none', 'general', 'special'] as const
/** 寡婦・ひとり親 */
export const WIDOW_STATUSES = ['none', 'widow', 'single_parent'] as const
/** 続柄 */
export const RELATIONS = ['spouse', 'child', 'parent', 'other'] as const

/** 保険料・掛金（保険料控除申告書） */
export const INSURANCE_FIELDS = [
  'lifeNewGeneral',
  'lifeOldGeneral',
  'lifeCareMedical',
  'lifeNewPension',
  'lifeOldPension',
  'earthquake',
  'oldLongTerm',
  'socialInsurance',
  'smallBusiness',
] as const
/** 前職（年の途中で入社した人） */
export const PREV_AMOUNT_FIELDS = ['prevPayment', 'prevSocialInsurance', 'prevTax'] as const
/** 金額の項目（円、小数不可） */
export const YEAR_END_AMOUNT_FIELDS = [
  'otherIncome',
  ...INSURANCE_FIELDS,
  ...PREV_AMOUNT_FIELDS,
  'housingLoanCredit',
] as const

export interface YearEndQuery {
  page?: number
  pageSize?: number
  year?: number
  deptId?: string
  status?: string
  keyword?: string
}

/** 年末調整は円なので小数は不可（后台 Money.requireScale） */
const noDecimals = (value: string | null | undefined) => !!value && amountScale(value) > 0
const yenMessage = () => tr('validation.amountScale', { currency: 'JPY', count: 0 })

const dependentSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, zodMsg('validation.required'))
      .max(100, zodMsg('validation.maxLength', { count: 100 })),
    nameKana: optionalText(100).nullable(),
    relation: z.enum(RELATIONS, zodMsg('validation.required')),
    birthDate: z.string(zodMsg('validation.required')).min(1, zodMsg('validation.required')),
    income: optionalAmountSchema(),
    livingTogether: z.boolean().nullable().optional(),
    disability: z.enum(DISABILITIES).nullable().optional(),
    nonResident: z.boolean().nullable().optional(),
    note: optionalText(200).nullable(),
  })
  .superRefine((v, ctx) => {
    if (noDecimals(v.income))
      ctx.addIssue({ code: 'custom', message: yenMessage(), path: ['income'] })
  })

/** 规则与后台 YearEndRequest 一致（配偶者は 1 人、金額は円、生年月日は未来不可） */
export const yearEndFormSchema = z
  .object({
    version: z.number().nullable().optional(),
    // 画面の選択肢は SELF_DISABILITIES（同居特別は扶養親族だけ、后台も検査）
    selfDisability: z.enum(DISABILITIES).nullable().optional(),
    widow: z.enum(WIDOW_STATUSES).nullable().optional(),
    workingStudent: z.boolean().nullable().optional(),
    otherIncome: optionalAmountSchema(),
    lifeNewGeneral: optionalAmountSchema(),
    lifeOldGeneral: optionalAmountSchema(),
    lifeCareMedical: optionalAmountSchema(),
    lifeNewPension: optionalAmountSchema(),
    lifeOldPension: optionalAmountSchema(),
    earthquake: optionalAmountSchema(),
    oldLongTerm: optionalAmountSchema(),
    socialInsurance: optionalAmountSchema(),
    smallBusiness: optionalAmountSchema(),
    prevPayment: optionalAmountSchema(),
    prevSocialInsurance: optionalAmountSchema(),
    prevTax: optionalAmountSchema(),
    housingLoanCredit: optionalAmountSchema(),
    prevCompany: optionalText(100).nullable(),
    note: optionalText(500).nullable(),
    dependents: z.array(dependentSchema).max(20),
    files: z
      .array(z.custom<FileInfo>())
      .max(20, zodMsg('order.filesMax', { count: 20 }))
      .transform((files): string[] | null => files.map((f) => f.id))
      .optional(),
  })
  .superRefine((v, ctx) => {
    for (const key of YEAR_END_AMOUNT_FIELDS)
      if (noDecimals(v[key])) ctx.addIssue({ code: 'custom', message: yenMessage(), path: [key] })
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())
    v.dependents.forEach((d, i) => {
      if (d.birthDate > today)
        ctx.addIssue({
          code: 'custom',
          message: tr('yearEnd.rules.birthDate'),
          path: ['dependents', i, 'birthDate'],
        })
      if (d.relation === 'spouse' && v.dependents.findIndex((x) => x.relation === 'spouse') !== i)
        ctx.addIssue({
          code: 'custom',
          message: tr('yearEnd.rules.spouse'),
          path: ['dependents', i, 'relation'],
        })
    })
  })

export type YearEndFormInput = z.input<typeof yearEndFormSchema>
export type YearEndFormValues = z.output<typeof yearEndFormSchema>

export const yearEndReopenSchema = z.object({
  version: z.number(),
  reason: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(500, zodMsg('validation.maxLength', { count: 500 })),
})
export type YearEndReopenValues = z.output<typeof yearEndReopenSchema>

// 编译期检查：枚举、表单与后台契约一致
export const _yearEndContract: [
  AssertEqual<YearEndState, YearEnd['status']>,
  AssertEqual<(typeof DISABILITIES)[number], YearEndDependent['disability']>,
  AssertEqual<(typeof DISABILITIES)[number], YearEnd['selfDisability']>,
  AssertEqual<(typeof WIDOW_STATUSES)[number], YearEnd['widow']>,
  AssertEqual<(typeof RELATIONS)[number], YearEndDependent['relation']>,
  AssertEqual<YearEndFormValues, Schemas['YearEndRequest']>,
] = [true, true, true, true, true, true]
