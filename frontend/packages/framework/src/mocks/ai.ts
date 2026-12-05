import type { AiFormFillRequest } from '../core/ai'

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
