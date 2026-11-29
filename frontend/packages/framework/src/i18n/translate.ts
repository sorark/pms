import type { ParseKeys } from 'i18next'
import i18n from 'i18next'

export type TranslationKey = ParseKeys<'translation'>
type Options = Record<string, unknown>

/** 非组件环境的翻译（请求层、toast、zod 等） */
// key 已由 TranslationKey 约束；i18next 对“联合 key + 插值参数”的严格类型无法推导，此处放宽
const looseT = (key: string, options?: Options) =>
  (i18n.t as unknown as (k: string, o?: Options) => string)(key, options)

export const tr = (key: TranslationKey, options?: Options): string => looseT(key, options)

/**
 * zod 自定义错误信息：校验时才翻译，切换语言后无需重建 schema。
 * options 可传函数，用于插值本身也需要翻译的场景。
 * @example z.string().min(2, zodMsg('validation.minLength', { count: 2 }))
 * @example z.enum(ROLES, zodMsg('validation.select', () => ({ label: tr('user.fields.role') })))
 */
export const zodMsg = (key: TranslationKey, options?: Options | (() => Options)) => ({
  error: () => tr(key, typeof options === 'function' ? options() : options),
})
