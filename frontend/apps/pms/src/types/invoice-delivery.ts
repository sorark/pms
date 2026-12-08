import { z } from 'zod'
import type { AssertEqual } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { optionalText } from './employee'

export const DELIVERY_METHODS = ['mail', 'post', 'hand'] as const
/** 手動で記録する送付方法（メールはシステムから送ると自動で記録） */
export const MANUAL_DELIVERY_METHODS = ['post', 'hand'] as const
export type DeliveryMethod = (typeof DELIVERY_METHODS)[number]

/** 送付記録・メール送信画面の初期値（与后台 InvoiceDeliveryResponse / MailDraft 一致） */
export type InvoiceDelivery = Schemas['InvoiceDeliveryResponse']
export type MailDraft = Schemas['MailDraft']

/** 宛先・CC の上限（后台 @Size(max = 10)） */
export const MAX_MAIL_RECIPIENTS = 10
const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/

/** 「,」「;」・空白・改行区切りのメールアドレス */
export const splitEmails = (v: string) =>
  v
    .normalize('NFKC')
    .split(/[\s,;]+/)
    .filter(Boolean)
    .filter((e, i, all) => all.indexOf(e) === i)

/** メールアドレスの一覧を 1 つの入力欄で受け付ける（エラーは欄の下に出す） */
const emailList = (min: number) =>
  z
    .string()
    .superRefine((v, ctx) => {
      const list = splitEmails(v)
      const issue = (message: string) => ctx.addIssue({ code: 'custom', message })
      if (list.length < min) issue(tr('validation.required'))
      else if (list.length > MAX_MAIL_RECIPIENTS)
        issue(tr('invoice.delivery.recipientsMax', { count: MAX_MAIL_RECIPIENTS }))
      else {
        const bad = list.find((e) => !EMAIL.test(e) || e.length > 254)
        if (bad) issue(tr('invoice.delivery.badEmail', { email: bad }))
      }
    })
    .transform(splitEmails)

/** メール送信。规则与后台 InvoiceMailRequest 一致（PDF は必ず添付） */
export const invoiceMailSchema = z.object({
  to: emailList(1),
  cc: emailList(0),
  subject: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(200, zodMsg('validation.maxLength', { count: 200 })),
  text: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(4000, zodMsg('validation.maxLength', { count: 4000 })),
})
export type InvoiceMailInput = z.input<typeof invoiceMailSchema>
export type InvoiceMailValues = z.output<typeof invoiceMailSchema>

/** 郵送・手渡しの記録。规则与后台 DeliveryRecordRequest 一致（送付日は今日以前：后台で確認） */
export const deliveryRecordSchema = z.object({
  method: z.enum(MANUAL_DELIVERY_METHODS),
  deliveredOn: z.string().min(1, zodMsg('validation.required')),
  note: optionalText(500),
})
export type DeliveryRecordInput = z.input<typeof deliveryRecordSchema>
export type DeliveryRecordValues = z.output<typeof deliveryRecordSchema>

// 编译期检查：枚举与后台一致，表单的值可以直接作为请求发送
export const _deliveryContract: [AssertEqual<DeliveryMethod, InvoiceDelivery['method']>] = [true]
export const _deliveryRequests = {
  mail: (v: InvoiceMailValues): Schemas['InvoiceMailRequest'] => v,
  record: (v: DeliveryRecordValues): Schemas['DeliveryRecordRequest'] => v,
}
