import { z } from 'zod'
import { amountSchema, refineAmountScale, type AssertEqual } from '@sorark/raku/core'
import { zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { optionalText } from './employee'

/** 社員の原価単価（時間単価）。適用開始月から次の単価の前月まで（endMonth） */
export type CostRate = Schemas['CostRateResponse']

/** 规则与后台 CostRateRequest 一致 */
export const costRateFormSchema = z
  .object({
    startMonth: z
      .string(zodMsg('validation.required'))
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, zodMsg('validation.required')),
    hourlyRate: amountSchema(),
    currency: z.string().nullable().optional(),
    note: optionalText(500),
    version: z.number().nullable().optional(),
  })
  .superRefine(refineAmountScale('hourlyRate', 'currency'))

export type CostRateFormInput = z.input<typeof costRateFormSchema>
export type CostRateFormValues = z.output<typeof costRateFormSchema>

export const _costRateContract: [AssertEqual<CostRateFormValues, Schemas['CostRateRequest']>] = [
  true,
]
