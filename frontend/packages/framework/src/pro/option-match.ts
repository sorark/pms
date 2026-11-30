import type { ReactNode } from 'react'
import type { Option } from './schema-form/types'

const textOf = (label: ReactNode) =>
  typeof label === 'string' || typeof label === 'number' ? String(label) : ''

/** 统一全角/半角、大小写，便于日文、中文环境下输入 */
const normalize = (s: string) => s.normalize('NFKC').toLowerCase().trim()

/** 默认匹配规则：关键字（空格分隔多个）全部出现在 value、label 文字或 keywords 中 */
export function matchOption(option: Option, keyword: string): boolean {
  const words = normalize(keyword).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const haystack = normalize(
    [option.value, textOf(option.label), ...(option.keywords ?? [])].join(' '),
  )
  return words.every((w) => haystack.includes(w))
}
