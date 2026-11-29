/** 支持的语言（新增语言：在这里加一项 + 新建 locales/<code>.ts + 在 i18n/index.ts 注册） */
export const LANGUAGES = [
  { code: 'zh-CN', label: '简体中文' },
  { code: 'ja', label: '日本語' },
  { code: 'en', label: 'English' },
] as const

export type Language = (typeof LANGUAGES)[number]['code']

export const DEFAULT_LANGUAGE: Language = 'en'

const isLanguage = (v: unknown): v is Language => LANGUAGES.some((l) => l.code === v)

/** 根据浏览器语言列表匹配：zh-* → zh-CN，ja-* → ja，en-* → en */
export function detectLanguage(candidates: readonly string[] = navigator.languages): Language {
  for (const raw of candidates) {
    if (isLanguage(raw)) return raw
    const base = raw.toLowerCase().split('-')[0]
    const hit = LANGUAGES.find((l) => l.code.toLowerCase().split('-')[0] === base)
    if (hit) return hit.code
  }
  return DEFAULT_LANGUAGE
}

export { isLanguage }
