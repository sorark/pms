import { z } from 'zod'
import type { AssertEqual } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'

export const BANK_ACCOUNT_TYPES = ['ordinary', 'checking', 'savings'] as const
export type BankAccountType = (typeof BANK_ACCOUNT_TYPES)[number]

/** 振込口座（与后台 BankAccountResponse 一致） */
export type BankAccount = Schemas['BankAccountResponse']
/** 取引先の振込口座（与后台 PartnerBankAccountResponse 一致。登録・変更の请求は社員と同じ） */
export type PartnerBankAccount = Schemas['PartnerBankAccountResponse']
/** 社員・取引先に共通の口座の項目（口座カードの表示用） */
export type BankAccountInfo = Omit<BankAccount, 'employeeId'>

/**
 * 口座名義の入力補助：NFKC（半角カナ → 全角、全角英数 → 半角）、平仮名 → 片仮名、英字 → 大文字、空白をまとめる。
 * 后台 BankAccountRequest.holder 同样转换
 */
export const toAccountHolder = (v: string) =>
  v
    .normalize('NFKC')
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .toUpperCase()
    .replace(/\s+/g, ' ')

const digits = (pattern: RegExp, message: Parameters<typeof zodMsg>[0]) =>
  z
    .string()
    .trim()
    .overwrite((v) => v.normalize('NFKC'))
    .min(1, zodMsg('validation.required'))
    .regex(pattern, zodMsg(message))

/** 登録 / 変更フォーム。规则与后台 BankAccountRequest 一致 */
export const bankAccountFormSchema = z.object({
  bankCode: digits(/^\d{4}$/, 'bankAccount.rules.bankCode'),
  /** 金融機関・支店の名称：マスタから選んだときに設定される（入力欄はなく、后台もマスタの名称で保存する） */
  bankName: z.string(),
  branchCode: digits(/^\d{3}$/, 'bankAccount.rules.branchCode'),
  branchName: z.string(),
  accountType: z.enum(
    BANK_ACCOUNT_TYPES,
    zodMsg('validation.select', () => ({ label: tr('bankAccount.fields.accountType') })),
  ),
  /** 1〜7 桁（后台补 0 为 7 桁） */
  accountNumber: digits(/^\d{1,7}$/, 'bankAccount.rules.accountNumber'),
  accountHolder: z
    .string()
    .trim()
    .overwrite(toAccountHolder)
    .min(1, zodMsg('validation.required'))
    .max(40, zodMsg('validation.maxLength', { count: 40 }))
    .regex(/^[ァ-ーA-Z0-9 ().,/-]+$/, zodMsg('bankAccount.rules.accountHolder')),
  /** 変更時：読み込んだときの version。登録時は null */
  version: z.number().nullable().optional(),
})
export type BankAccountFormInput = z.input<typeof bankAccountFormSchema>
export type BankAccountFormValues = z.output<typeof bankAccountFormSchema>

export const _bankAccountContract: [
  AssertEqual<BankAccountType, BankAccount['accountType']>,
  AssertEqual<BankAccountInfo, Omit<PartnerBankAccount, 'partnerId'>>,
  AssertEqual<BankAccountFormValues, Schemas['BankAccountRequest']>,
] = [true, true, true]

/** 振込口座の登録・変更申請（本人がマイページから申請、承認後に反映）。规则与登録フォームと同じ */
export const bankAccountChangeSchema = bankAccountFormSchema.omit({ version: true }).extend({
  reason: z
    .string()
    .trim()
    .max(500, zodMsg('validation.maxLength', { count: 500 }))
    .transform((v) => v || null)
    .optional(),
})
export type BankAccountChangeInput = z.input<typeof bankAccountChangeSchema>
export type BankAccountChangeValues = z.output<typeof bankAccountChangeSchema>

/** 申请内容（承认画面），与后台 BankAccountChange 一致 */
export type BankAccountChange = Schemas['BankAccountChangeRequest'] & { employeeId: string }
/** 申请时的口座（未登録の場合 snapshot は null） */
export type BankAccountSnapshot = Omit<Schemas['BankAccountChangeRequest'], 'reason'>

export const _bankAccountChangeContract: [
  AssertEqual<BankAccountChangeValues, Schemas['BankAccountChangeRequest']>,
] = [true]
