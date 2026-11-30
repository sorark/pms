import { enUS, ja, zhCN, type Locale } from 'date-fns/locale'
import { useTranslation } from 'react-i18next'
import type { Language } from './config'
import { formatAmount, type FormatAmountOptions } from '../core/money'

const DATE_LOCALES: Record<Language, Locale> = { 'zh-CN': zhCN, ja, en: enUS }

/** 当前语言对应的 date-fns locale 与数字格式化 */
export function useLocale() {
  const { i18n } = useTranslation()
  const lang = (i18n.resolvedLanguage ?? i18n.language) as Language
  return {
    lang,
    dateLocale: DATE_LOCALES[lang] ?? enUS,
    formatNumber: (n: number, opts?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat(lang, opts).format(n),
    /** 金额（字符串）按当前语言格式化，见 core/money 的 formatAmount */
    formatAmount: (value: string | null | undefined, opts?: FormatAmountOptions) =>
      formatAmount(value, lang, opts),
  }
}
