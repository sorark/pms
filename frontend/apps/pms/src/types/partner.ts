import { z } from 'zod'
import type { AssertEqual, PageParams } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { nameSchema } from './dept'
import { optionalId, optionalPattern, optionalText, toKatakana } from './employee'

export const PARTNER_STATUSES = ['active', 'stopped'] as const
export const PARTNER_TYPES = ['customer', 'supplier'] as const
export type PartnerStatus = (typeof PARTNER_STATUSES)[number]
export type PartnerType = (typeof PARTNER_TYPES)[number]
/** 振込手数料の負担：当方負担 / 先方負担（差し引いて振り込む） */
export const TRANSFER_FEE_BEARERS = ['ours', 'theirs'] as const
export type TransferFeeBearer = (typeof TRANSFER_FEE_BEARERS)[number]

/** 取引先・先方担当者（与后台 PartnerResponse / ContactResponse 一致） */
export type Partner = Schemas['PartnerResponse']
export type PartnerContact = Schemas['ContactResponse']

/**
 * 画面での取引先の表示「コード 名称」（同名の取引先を見分ける）。下拉框の選択肢と同じ並び。
 * 請求書・メール等の対外文書では名称のみ（請求先名）
 */
export function partnerLabel(p?: { code?: string | null; name?: string | null } | null) {
  if (!p?.name) return '-'
  return p.code ? `${p.code} ${p.name}` : p.name
}

/** 締日・支払日の「末日」 */
export const LAST_DAY = 31
/** 支払月：0 当月 / 1 翌月 / 2 翌々月 / 3 3ヶ月後 */
export const PAYMENT_MONTHS = [0, 1, 2, 3] as const

/**
 * 法人番号のチェックデジット（与后台 CorporateNumber.isValid 相同）：
 * 先頭 1 桁 = 9 − (Σ Pn × Qn mod 9)。Pn は残り 12 桁の下位から n 桁目、Qn は n が奇数なら 1、偶数なら 2
 */
export function isCorporateNumber(v: string) {
  if (!/^\d{13}$/.test(v)) return false
  let sum = 0
  for (let n = 1; n <= 12; n++) sum += Number(v[13 - n]) * (n % 2 === 1 ? 1 : 2)
  return Number(v[0]) === 9 - (sum % 9)
}

/** 下拉框的数字（締日など）：空字符串提交为 null */
const optionalNumber = z
  .string()
  .transform((v) => (v ? Number(v) : null))
  .optional()

/** 英語名：半角英数字・記号 */
const english = (max: number) => optionalPattern(/^[\x20-\x7E]+$/, 'rules.english', max)

const phone = optionalPattern(/^[0-9+() -]+$/, 'rules.phone', 20)

/** 新增 / 编辑表单。规则与后台 PartnerRequest 一致（コードは自動採番） */
export const partnerFormSchema = z
  .object({
    name: nameSchema(100),
    /** 平仮名・半角カナ・全角英数字は変換 */
    nameKana: z
      .string()
      .trim()
      .overwrite(toKatakana)
      .min(1, zodMsg('validation.required'))
      .max(200, zodMsg('validation.maxLength', { count: 200 }))
      .regex(/^[\u30A1-\u30FC\u3000 A-Za-z0-9]+$/, zodMsg('rules.partnerKana')),
    shortName: optionalText(50),
    nameEn: english(200),
    shortNameEn: english(50),
    customer: z.boolean().optional(),
    supplier: z.boolean().optional(),
    representative: optionalText(50),
    corporateNumber: z
      .string()
      .trim()
      .overwrite((v) => v.normalize('NFKC'))
      .refine((v) => !v || isCorporateNumber(v), zodMsg('rules.corporateNumber'))
      .transform((v) => v || null)
      .optional(),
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
    address: optionalText(200),
    phone,
    fax: phone,
    url: optionalPattern(/^https?:\/\/\S+$/, 'rules.url', 200),
    closingDay: optionalNumber,
    paymentMonth: optionalNumber,
    paymentDay: optionalNumber,
    /** 省略は当方負担 */
    transferFeeBearer: z.enum(TRANSFER_FEE_BEARERS).nullable().optional(),
    ownerId: optionalId,
    status: z.enum(
      PARTNER_STATUSES,
      zodMsg('validation.select', () => ({ label: tr('partner.fields.status') })),
    ),
    note: optionalText(1000),
    version: z.number().nullable().optional(),
  })
  // 区分はどれか一つ（项目に属さない：表单上方に表示。后台同样检查）
  .refine((v) => v.customer || v.supplier, zodMsg('partner.typeRequired'))
  // 支払条件は 3 項目とも入力するかすべて空：未入力の項目の下に表示
  .superRefine((v, ctx) => {
    const terms = ['closingDay', 'paymentMonth', 'paymentDay'] as const
    const missing = terms.filter((k) => v[k] == null)
    if (missing.length > 0 && missing.length < terms.length)
      ctx.addIssue({
        code: 'custom',
        path: [missing[0]],
        message: tr('partner.paymentTermsIncomplete'),
      })
  })
export type PartnerFormInput = z.input<typeof partnerFormSchema>
export type PartnerFormValues = z.output<typeof partnerFormSchema>

/** 先方担当者。规则与后台 ContactRequest 一致 */
export const contactFormSchema = z.object({
  name: nameSchema(50),
  nameKana: z
    .string()
    .trim()
    .overwrite(toKatakana)
    .max(100, zodMsg('validation.maxLength', { count: 100 }))
    .refine((v) => !v || /^[\u30A1-\u30FC\u3000 ]+$/.test(v), zodMsg('rules.kana'))
    .transform((v) => v || null)
    .optional(),
  department: optionalText(100),
  title: optionalText(50),
  email: z
    .string()
    .trim()
    .max(254, zodMsg('validation.maxLength', { count: 254 }))
    .refine((v) => !v || z.email().safeParse(v).success, zodMsg('validation.email'))
    .transform((v) => v || null)
    .optional(),
  phone,
  mobile: phone,
  primary: z.boolean().optional(),
  note: optionalText(500),
  version: z.number().nullable().optional(),
})
export type ContactFormInput = z.input<typeof contactFormSchema>
export type ContactFormValues = z.output<typeof contactFormSchema>

// 编译期检查：枚举、表单与后台契约一致
export const _partnerContract: [
  AssertEqual<PartnerStatus, Partner['status']>,
  AssertEqual<TransferFeeBearer, Partner['transferFeeBearer']>,
  AssertEqual<PartnerFormValues, Schemas['PartnerRequest']>,
  AssertEqual<ContactFormValues, Schemas['ContactRequest']>,
] = [true, true, true, true]

export interface PartnerQuery extends Partial<PageParams> {
  /** AI 条件：ai 视图上的 SQL 条件式（AI 筛选生成，后台以用户的权限只读执行） */
  aiWhere?: string
  /** コード、名称、カナ、略称、英語名、法人番号 */
  keyword?: string
  type?: PartnerType
  status?: PartnerStatus
  ownerId?: string
  /** 排序 field.asc | field.desc，默认コード升序 */
  sort?: string
}
