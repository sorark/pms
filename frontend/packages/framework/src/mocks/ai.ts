import type { AiChatRequest, AiFormFillRequest } from '../core/ai'

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/

/**
 * mock 模式下代替 AI 的简单读取（createSystemMocks 的 aiFormFill 用）：
 * 按「项目名：值」「项目名: 值」逐行读取，选项按名称或值匹配；邮箱类项目没有找到时取文中第一个邮箱地址。
 * 只用于演示和测试，不是真正的 AI。
 */
export function labelValueFormFill({
  fields,
  text = '',
}: AiFormFillRequest): Record<string, unknown> {
  const lines = text.split(/\r?\n/)
  const out: Record<string, unknown> = {}
  for (const f of fields) {
    const keys = [f.label, f.name].filter((k): k is string => !!k)
    let raw: string | undefined
    for (const line of lines) {
      const m = /^\s*([^:：]+?)\s*[:：]\s*(.+?)\s*$/.exec(line)
      if (m && keys.some((k) => k.toLowerCase() === m[1].toLowerCase())) {
        raw = m[2]
        break
      }
    }
    if (raw === undefined && /mail/i.test(f.name)) raw = EMAIL.exec(text)?.[0]
    if (raw === undefined) continue
    switch (f.kind) {
      case 'select': {
        const o = f.options?.find((o) => o.value === raw || o.label === raw)
        if (o) out[f.name] = o.value
        break
      }
      case 'number':
      case 'amount': {
        const n = raw.replace(/[,\s¥￥$円]/g, '')
        if (/^-?\d+(\.\d+)?$/.test(n)) out[f.name] = f.kind === 'number' ? Number(n) : n
        break
      }
      case 'boolean':
        if (/^(true|yes|是|はい)$/i.test(raw)) out[f.name] = true
        else if (/^(false|no|否|いいえ)$/i.test(raw)) out[f.name] = false
        break
      case 'date':
        if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) out[f.name] = raw
        break
      default:
        out[f.name] = raw
    }
  }
  return out
}

/**
 * mock 模式下代替 AI 的多行读取（createSystemMocks 的 aiFormFillRows 用）：文字是以制表符或逗号分隔的表，
 * 第一行为项目名（label 或 name），之后每行一条记录。值的转换同 labelValueFormFill。只用于演示和测试。
 */
export function tableFormFillRows({
  fields,
  text = '',
}: AiFormFillRequest): Record<string, unknown>[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length < 2) return []
  const split = (line: string) => line.split(line.includes('\t') ? '\t' : ',').map((c) => c.trim())
  const header = split(lines[0])
  return lines.slice(1).map((line) => {
    const cells = split(line)
    const text = header.map((h, i) => `${h}: ${cells[i] ?? ''}`).join('\n')
    return labelValueFormFill({ fields, text })
  })
}

const GUIDE = {
  'zh-CN': {
    found: '可以在以下画面操作：',
    list: '你可以使用以下画面：',
    none: '（演示模式）没有真实的 AI，只能按画面名称回答。你可以使用以下画面：',
  },
  ja: {
    found: '次の画面で操作できます：',
    list: '利用できる画面は次のとおりです：',
    none: '（デモモード）実際の AI はないため、画面名でのみ回答します。利用できる画面：',
  },
  en: {
    found: 'You can do this on these screens:',
    list: 'You can use these screens:',
    none: '(Demo mode) There is no real AI; it can only answer by screen name. Your screens:',
  },
}

/**
 * mock 模式下代替 AI 对话的简单回答（createSystemMocks 的 aiChat 用）：
 * 问题中含有画面名称（或「画面」）时给出该画面的链接，否则列出可以使用的画面。只用于演示和测试。
 */
export function screenGuideChat(
  { messages, screens = [] }: AiChatRequest,
  lang: 'zh-CN' | 'ja' | 'en',
): string {
  const question = messages.at(-1)?.content.toLowerCase() ?? ''
  const text = GUIDE[lang]
  const link = (s: { title: string; path: string }) => `- [${s.title}](${s.path})`
  const matched = screens.filter((s) => {
    const name = s.title.split(' / ').at(-1)!.toLowerCase()
    return question.includes(name)
  })
  if (matched.length) return [text.found, ...matched.map(link)].join('\n')
  const asksScreens = /画面|screen/i.test(question)
  return [asksScreens ? text.list : text.none, ...screens.map(link)].join('\n')
}

/**
 * mock 模式下代替 AI 筛选的简单读取（createSystemMocks 的 aiSearch 用）：
 * 文中出现选项名称（如「停用」「重点客户」）时设定该下拉项目。只用于演示和测试，不是真正的 AI。
 */
export function optionLabelSearch({
  fields,
  text = '',
}: AiFormFillRequest): Record<string, string> {
  const q = text.toLowerCase()
  const out: Record<string, string> = {}
  for (const f of fields) {
    if (f.kind !== 'select') continue
    // 长的名称优先（避免「启用」匹配到「不启用」之类的一部分）
    const options = [...(f.options ?? [])].sort(
      (a, b) => (b.label ?? b.value).length - (a.label ?? a.value).length,
    )
    const hit = options.find((o) => q.includes((o.label ?? o.value).toLowerCase()))
    if (hit) out[f.name] = hit.value
  }
  return out
}
