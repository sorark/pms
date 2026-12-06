import type { AiFormField } from '../core/ai'
import { textOf } from './schema-form/ai-fields'
import type { SearchField } from './search-form'

/** 可以让 AI 设定的筛选项目：文本、日期、有固定选项的下拉框（远程搜索的不交给 AI） */
export function aiSearchFieldsOf(fields: SearchField[]): AiFormField[] {
  const out: AiFormField[] = []
  for (const f of fields) {
    const label = f.label
    if (!f.type || f.type === 'input') out.push({ name: f.name, kind: 'text', label })
    else if (f.type === 'date') out.push({ name: f.name, kind: 'date', label })
    else if (!f.remote && f.options?.length)
      out.push({
        name: f.name,
        kind: 'select',
        label,
        options: f.options
          .filter((o) => !o.disabled)
          .map((o) => ({ value: o.value, label: textOf(o.label).trim() || o.code || undefined })),
      })
  }
  return out
}
