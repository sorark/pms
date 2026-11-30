import { z } from 'zod'
import { tr, zodMsg } from '../i18n/translate'

/**
 * 金额约定（与后台 raku-core 的 Money 一致）：
 * - 接口中金额是字符串（如 "12345.67"），币种是 ISO 4217 代码（JPY / USD / CNY）
 * - 前端**不对金额做加减乘除**，合计、税额等由后台计算；这里只负责校验、规范化和显示
 * - 小数位由币种决定：JPY 0 位，USD / CNY 2 位
 */

/** 整数最多 13 位、小数最多 2 位（对应数据库 numeric(15,2)），允许负号 */
const AMOUNT_RE = /^-?\d{1,13}(\.\d{1,2})?$/

/** 是否为合法的金额字符串（整数最多 13 位、小数最多 2 位） */
export const isAmount = (value: string) => AMOUNT_RE.test(value)

/** 币种的小数位数（JPY → 0，USD → 2）；未知币种按 2 位 */
export function currencyDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    )
  } catch {
    return 2
  }
}

/** 金额字符串的小数位数（忽略末尾的 0："1000.00" → 0，"12.50" → 1） */
export function amountScale(value: string): number {
  const frac = value.split('.')[1]?.replace(/0+$/, '') ?? ''
  return frac.length
}

/**
 * 规范化用户输入：全角数字和符号转半角（日文输入法）、去掉千分位逗号和空格。
 * 不做舍入，不转换为数字。
 */
export function normalizeAmount(input: string): string {
  return input
    .replace(/[０-９．－，]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[,\s]/g, '')
    .replace(/^(-?)0+(?=\d)/, '$1')
}

export interface FormatAmountOptions {
  /** ISO 4217 币种代码；指定后按币种的小数位显示并带符号（¥ / $ / CN¥） */
  currency?: string | null
  /** 'symbol'（默认）带币种符号；'code' 显示代码（JPY 1,000）；'none' 只显示数字 */
  display?: 'symbol' | 'code' | 'none'
}

/**
 * 格式化金额字符串：千分位、币种小数位、币种符号。
 * 直接把字符串交给 Intl（ES2023 起按十进制精确处理），不经过浮点数。
 */
export function formatAmount(
  value: string | null | undefined,
  locale: string,
  { currency, display = 'symbol' }: FormatAmountOptions = {},
): string {
  if (value === null || value === undefined || value === '') return ''
  const opts: Intl.NumberFormatOptions = currency
    ? display === 'none'
      ? {
          minimumFractionDigits: currencyDigits(currency),
          maximumFractionDigits: currencyDigits(currency),
        }
      : { style: 'currency', currency, currencyDisplay: display }
    : { maximumFractionDigits: 2 }
  // TS 的 lib 声明尚未包含字符串参数（Intl.NumberFormat v3），运行时各主流浏览器已支持
  return new Intl.NumberFormat(locale, opts).format(value as unknown as number)
}

/** 币种下拉选项："JPY - 日元" */
export function currencyOptions(codes: readonly string[], locale: string) {
  let names: Intl.DisplayNames | undefined
  try {
    names = new Intl.DisplayNames(locale, { type: 'currency' })
  } catch {
    names = undefined
  }
  return codes.map((code) => ({ value: code, label: `${code} - ${names?.of(code) ?? code}` }))
}

export interface AmountSchemaOptions {
  /** 允许负数，默认 false */
  negative?: boolean
}

/**
 * 金额字段的 zod schema（输入为字符串，校验格式与范围，输出仍是字符串）。
 * 必填用 amountSchema()；可空用 amountSchema().nullable() 配合 emptyToNull。
 * 币种小数位的校验需要同时看两个字段，用 refineAmountScale。
 */
export function amountSchema({ negative = false }: AmountSchemaOptions = {}) {
  return z
    .string(zodMsg('validation.required'))
    .transform(normalizeAmount)
    .pipe(
      z
        .string()
        .min(1, zodMsg('validation.required'))
        .regex(AMOUNT_RE, zodMsg('validation.amount'))
        .refine((v) => negative || !v.startsWith('-'), zodMsg('validation.amountMin')),
    )
}

/** 可空金额：空字符串 → null；字段可省略（与后台 `@Schema(nullable = true) BigDecimal` 对应） */
export function optionalAmountSchema(options?: AmountSchemaOptions) {
  return z
    .union([z.literal(''), z.null(), z.undefined(), amountSchema(options)])
    .transform((v) => (v === '' || v === undefined ? null : v))
    .optional()
}

/**
 * 对象级校验：金额的小数位不能超过币种允许的位数（JPY 不能有小数）。
 * @example z.object({ amount: amountSchema(), currency: z.string() }).superRefine(refineAmountScale('amount', 'currency'))
 */
export function refineAmountScale<K extends string, C extends string>(
  amountKey: K,
  currencyKey: C,
) {
  return (values: Partial<Record<K | C, unknown>>, ctx: z.RefinementCtx) => {
    const amount = values[amountKey]
    const currency = values[currencyKey]
    if (typeof amount !== 'string' || typeof currency !== 'string' || !amount) return
    const digits = currencyDigits(currency)
    if (amountScale(amount) > digits) {
      ctx.addIssue({
        code: 'custom',
        path: [amountKey],
        message: tr('validation.amountScale', { currency, count: digits }),
      })
    }
  }
}
