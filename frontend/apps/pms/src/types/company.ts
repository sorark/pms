import { z } from 'zod'
import { optionalAmountSchema, type AssertEqual } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { BANK_ACCOUNT_TYPES, toAccountHolder } from './bank-account'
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

/** 振込元の項目（画面では平らに並べ、提交時に payer にまとめる） */
const PAYER_KEYS = [
  'clientCode',
  'clientName',
  'bankCode',
  'branchCode',
  'payerAccountNumber',
] as const

/** 規則与后台 CompanyRequest 一致。振込元（全銀データ）は全項目入力するか、すべて空 */
export const companyFormSchema = z
  .object({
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
    url: optionalPattern(/^https?:\/\/\S+$/, 'rules.url', 200),
    bankAccounts: z
      .array(companyBankAccountSchema)
      .max(MAX_COMPANY_ACCOUNTS, zodMsg('company.accountsMax', { count: MAX_COMPANY_ACCOUNTS })),
    /** 請求書送付メールのテンプレート（空は既定の文面） */
    mailSubject: optionalText(200),
    mailBody: optionalText(4000),
    /** 振込元：委託者コード（10 桁）・依頼人名（カナ）・振込元口座。金融機関・支店はマスタから選ぶ */
    clientCode: z
      .string()
      .trim()
      .overwrite((v) => v.normalize('NFKC'))
      .refine((v) => !v || /^\d{10}$/.test(v), zodMsg('company.payer.rules.clientCode')),
    clientName: z
      .string()
      .trim()
      .overwrite(toAccountHolder)
      .max(40, zodMsg('validation.maxLength', { count: 40 }))
      .refine(
        (v) => !v || /^[ァ-ーA-Z0-9 ().,/-]+$/.test(v),
        zodMsg('bankAccount.rules.accountHolder'),
      ),
    bankCode: z.string(),
    bankName: z.string(),
    branchCode: z.string(),
    branchName: z.string(),
    payerAccountType: z.enum(BANK_ACCOUNT_TYPES),
    payerAccountNumber: z
      .string()
      .trim()
      .overwrite((v) => v.normalize('NFKC'))
      .refine((v) => !v || /^\d{1,7}$/.test(v), zodMsg('bankAccount.rules.accountNumber')),
    /** 先方負担の取引先に振り込むとき差し引く振込手数料（既定の通貨） */
    transferFee: optionalAmountSchema(),
    version: z.number().nullable().optional(),
  })
  .superRefine((v, ctx) => {
    const filled = PAYER_KEYS.filter((k) => v[k])
    if (filled.length === 0 || filled.length === PAYER_KEYS.length) return
    for (const k of PAYER_KEYS)
      if (!v[k])
        ctx.addIssue({ code: 'custom', path: [k], message: tr('company.payer.incomplete') })
  })
  .transform(
    ({
      clientCode,
      clientName,
      bankCode,
      bankName,
      branchCode,
      branchName,
      payerAccountType,
      payerAccountNumber,
      ...rest
    }): Schemas['CompanyRequest'] => ({
      ...rest,
      payer: clientCode
        ? {
            clientCode,
            clientName,
            bankCode,
            bankName,
            branchCode,
            branchName,
            accountType: payerAccountType,
            accountNumber: payerAccountNumber,
          }
        : null,
    }),
  )
/**
 * 署名用の差し込み項目（与后台 MailTemplates.signature 一致）：送信する本人（登录用户）的姓名・部署・邮箱・电话与自社信息。
 * 差し込み項目があってその値がすべて空の行は削除される
 */
export const SIGNATURE_PLACEHOLDERS = [
  '送信者',
  '送信者部署',
  '送信者メール',
  '送信者電話',
  '自社名',
  '郵便番号',
  '住所',
  '自社電話',
  'ホームページ',
] as const

/** 既定の署名（请求书・注文書邮件共用，与后台 DEFAULT_BODY / BODY 的结尾一致） */
export const DEFAULT_MAIL_SIGNATURE = `──────────────────────
{自社名}
{送信者部署}\u3000{送信者}
〒{郵便番号}\u3000{住所}
TEL：{送信者電話}
Mail：{送信者メール}
{ホームページ}
──────────────────────`

/** テンプレートの差し込み項目（请求书邮件发送时替换） */
export const MAIL_PLACEHOLDERS = [
  '取引先',
  '担当者',
  '請求番号',
  '件名',
  '請求金額',
  '支払期限',
  ...SIGNATURE_PLACEHOLDERS,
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

${DEFAULT_MAIL_SIGNATURE}`

export type CompanyFormInput = z.input<typeof companyFormSchema>
export type CompanyFormValues = z.output<typeof companyFormSchema>

export const _companyContract: [
  AssertEqual<CompanyFormValues, Schemas['CompanyRequest']>,
  AssertEqual<CompanyFormValues['bankAccounts'][number], Schemas['CompanyBankAccountDto']>,
  AssertEqual<NonNullable<CompanyFormValues['payer']>, Schemas['PayerAccountDto']>,
] = [true, true, true]

/** 自社情報の画面表示値（表单输入值） */
export const companyFormValues = (c: Company): CompanyFormInput => ({
  name: c.name,
  invoiceNumber: c.invoiceNumber ?? '',
  postalCode: c.postalCode ?? '',
  address: c.address ?? '',
  phone: c.phone ?? '',
  url: c.url ?? '',
  bankAccounts: c.bankAccounts,
  mailSubject: c.mailSubject ?? '',
  mailBody: c.mailBody ?? '',
  clientCode: c.payer?.clientCode ?? '',
  clientName: c.payer?.clientName ?? '',
  bankCode: c.payer?.bankCode ?? '',
  bankName: c.payer?.bankName ?? '',
  branchCode: c.payer?.branchCode ?? '',
  branchName: c.payer?.branchName ?? '',
  payerAccountType: c.payer?.accountType ?? 'ordinary',
  payerAccountNumber: c.payer?.accountNumber ?? '',
  transferFee: c.transferFee ?? '',
  version: c.version,
})
