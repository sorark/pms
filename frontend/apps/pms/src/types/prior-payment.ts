import { z } from 'zod'
import { amountSchema, refineAmountScale, type AssertEqual } from '@sorark/raku/core'
import { zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { optionalText } from './employee'

/** 導入前の給与支払実績（支給日ごと）。年末調整・源泉徴収票の合計に含める */
export type PriorPayment = Schemas['PriorPaymentResponse']
/** 社員・年ごとの一覧と合計 */
export type PriorPaymentList = Schemas['PriorPaymentList']

/** 规则与后台 PriorPaymentRequest 一致 */
export const priorPaymentFormSchema = z
  .object({
    payDate: z.string().min(1, zodMsg('validation.required')),
    taxable: amountSchema(),
    socialInsurance: amountSchema(),
    incomeTax: amountSchema(),
    currency: z.string().nullable().optional(),
    note: optionalText(500),
    version: z.number().nullable().optional(),
  })
  .superRefine(refineAmountScale('taxable', 'currency'))
  .superRefine(refineAmountScale('socialInsurance', 'currency'))
  .superRefine(refineAmountScale('incomeTax', 'currency'))

export type PriorPaymentFormInput = z.input<typeof priorPaymentFormSchema>
export type PriorPaymentFormValues = z.output<typeof priorPaymentFormSchema>

export const _priorPaymentContract: [
  AssertEqual<PriorPaymentFormValues, Schemas['PriorPaymentRequest']>,
] = [true]
