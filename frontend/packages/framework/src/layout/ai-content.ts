/** AI 助手回答的显示：姓名代号换回姓名、只保留系统内链接 */

export type AiContentPart =
  | { type: 'text'; text: string }
  | { type: 'link'; text: string; href: string }
  /** [[chart:ID]]：回答的 charts 中的图表 */
  | { type: 'chart'; id: string }

const TOKEN = /\[\[P:[0-9a-f]{8}]]/g
const LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g
const CHART = /\[\[chart:(C\d{1,3})]]\n?/g

/** 只允许本系统内的路径（AI 的回答中不出现外部链接） */
export const isAppPath = (href: string) =>
  href.startsWith('/') && !href.startsWith('//') && !href.includes('\\') && !href.includes(':')

/**
 * 把 AI 的回答拆成文字与链接：姓名代号换成姓名（没有对应时为 unknown），
 * [文字](/路径) 为系统内链接，其他链接只显示文字，[[chart:ID]] 为图表。
 */
export function parseAiContent(
  content: string,
  names: Record<string, string>,
  unknown = '?',
): AiContentPart[] {
  const text = content.replace(TOKEN, (token) => names[token] ?? unknown)
  const parts: AiContentPart[] = []
  let last = 0
  for (const m of text.matchAll(CHART)) {
    if (m.index > last) parts.push(...parseLinks(text.slice(last, m.index)))
    parts.push({ type: 'chart', id: m[1] })
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push(...parseLinks(text.slice(last)))
  return parts
}

function parseLinks(text: string): AiContentPart[] {
  const parts: AiContentPart[] = []
  let last = 0
  for (const m of text.matchAll(LINK)) {
    if (m.index > last) parts.push({ type: 'text', text: text.slice(last, m.index) })
    parts.push(
      isAppPath(m[2]) ? { type: 'link', text: m[1], href: m[2] } : { type: 'text', text: m[1] },
    )
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push({ type: 'text', text: text.slice(last) })
  return parts
}
