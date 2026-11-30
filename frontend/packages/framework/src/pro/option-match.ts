import type { ReactNode } from 'react'
import { tr } from '../i18n/translate'
import type { Option } from './schema-form/types'

export const textOf = (label: ReactNode) =>
  typeof label === 'string' || typeof label === 'number' ? String(label) : ''

/** 统一全角/半角、大小写，便于日文、中文环境下输入 */
const normalize = (s: string) => s.normalize('NFKC').toLowerCase().trim()

/** 默认匹配规则：关键字（空格分隔多个）全部出现在 value、code、label 文字或 keywords 中 */
export function matchOption(option: Option, keyword: string): boolean {
  const words = normalize(keyword).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = normalize(
    [option.value, option.code ?? '', textOf(option.label), ...(option.keywords ?? [])].join(' '),
  )
  return words.every((w) => haystack.includes(w))
}

/**
 * 选项的纯文字（系统原生下拉框、表格单元格、导出等无法用样式区分的场合）。
 * 有 code 时为「Code：名称」（分隔符随语言），label 不是纯文本时返回空串
 */
export function optionText(option: Pick<Option, 'code' | 'label'>): string {
  const name = textOf(option.label)
  return option.code === undefined ? name : tr('common.codeName', { code: option.code, name })
}

/** 一组选项中最长 code 的字符数，用于列表中 code 列对齐；没有 code 时为 undefined */
export function codeWidth(options: readonly Pick<Option, 'code'>[]): number | undefined {
  let max = 0
  for (const o of options) if (o.code) max = Math.max(max, o.code.length)
  return max || undefined
}
