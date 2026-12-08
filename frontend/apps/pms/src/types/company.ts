import { z } from 'zod'
import type { AssertEqual } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { BANK_ACCOUNT_TYPES } from './bank-account'
import { nameSchema } from './dept'
import { optionalPattern, optionalText } from './employee'

/** 自社情報（与后台 CompanyResponse 一致）。未登録のときは name が空、version が null */
export type Company = Schemas['CompanyResponse']

/** 振込先口座の上限（后台 @Size(max = 5)） */
export const MAX_COMPANY_ACCOUNTS = 5

const companyBankAccountSchema = z.object({
  bankName: nameSchema(50),
  branchName: nameSchema(50),
  accountType: z.enum(
    BANK_ACCOUNT_TYPES,
    zodMsg('validation.select', () => ({ label: tr('bankAccount.fields.accountType') })),
  ),
  /** 1〜7 桁（后台补 0 为 7 桁） */
  accountNumber: z
    .string()
    .trim()
    .overwrite((v) => v.normalize('NFKC'))
    .min(1, zodMsg('validation.required'))
    .regex(/^\d{1,7}$/, zodMsg('bankAccount.rules.accountNumber')),
  accountHolder: nameSchema(40),
})

/** 規則与后台 CompanyRequest 一致 */
export const companyFormSchema = z.object({
  name: nameSchema(200),
  /** 小文字の t も可、提交时大写 */
  invoiceNumber: z
    .string()
    .trim()
    .overwrite((v) => v.normalize('NFKC').toUpperCase())
    .refine((v) => !v || /^T\d{13}$/.test(v), zodMsg('rules.invoiceNumber'))
    .transform((v) => v || null)
    .optional(),
  /** 1234567 也可以，提交为 123-4567 */
  postalCode: z
    .string()
    .trim()
    .overwrite((v) => v.normalize('NFKC'))
    .refine((v) => !v || /^\d{3}-?\d{4}$/.test(v), zodMsg('rules.postalCode'))
    .transform((v) => (v ? `${v.slice(0, 3)}-${v.slice(-4)}` : null))
    .optional(),
  address: optionalText(300),
  phone: optionalPattern(/^[0-9+() -]+$/, 'rules.phone', 20),
  bankAccounts: z
    .array(companyBankAccountSchema)
    .max(MAX_COMPANY_ACCOUNTS, zodMsg('company.accountsMax', { count: MAX_COMPANY_ACCOUNTS })),
  /** 請求書送付メールのテンプレート（空は既定の文面） */
  mailSubject: optionalText(200),
  mailBody: optionalText(4000),
  version: z.number().nullable().optional(),
})
/** テンプレートの差し込み項目（请求书邮件发送时替换） */
export const MAIL_PLACEHOLDERS = [
  '取引先',
  '担当者',
  '請求番号',
  '件名',
  '請求金額',
  '支払期限',
  '自社名',
] as const

/** 既定の件名・本文（与后台 InvoiceDeliveryService.DEFAULT_SUBJECT / DEFAULT_BODY 一致） */
export const DEFAULT_MAIL_SUBJECT = '【請求書送付】{件名}（{請求番号}）'
export const DEFAULT_MAIL_BODY = `{取引先}
{担当者} 様

いつもお世話になっております。{自社名}でございます。

{件名}の請求書を添付にてお送りいたします。
ご確認のほど、よろしくお願いいたします。

請求番号：{請求番号}
ご請求金額：{請求金額}（税込）
お支払期限：{支払期限}

{自社名}`

export type CompanyFormInput = z.input<typeof companyFormSchema>
export type CompanyFormValues = z.output<typeof companyFormSchema>

export const _companyContract: [
  AssertEqual<CompanyFormValues, Schemas['CompanyRequest']>,
  AssertEqual<CompanyFormValues['bankAccounts'][number], Schemas['CompanyBankAccountDto']>,
] = [true, true]
