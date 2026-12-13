import { isValidElement, type ReactNode } from 'react'
import type { FieldValues } from 'react-hook-form'
import type { AiFieldKind, AiFormField } from '../../core/ai'
import type { FieldConfig, FieldType, ListItemField } from './types'

const KIND: Partial<Record<FieldType, AiFieldKind>> = {
  input: 'text',
  textarea: 'text',
  number: 'number',
  amount: 'amount',
  date: 'date',
  checkbox: 'boolean',
  switch: 'boolean',
  select: 'select',
  radio: 'select',
  combobox: 'select',
}

/** 标签等 ReactNode 中的文字（AI 据此判断该填什么） */
export function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

/**
 * 可以让 AI 填写的项目：显示中、可编辑的项目。密码、自定义控件（render）、
 * 远程搜索的下拉框（选项无法一次列出）不交给 AI。
 */
export function aiFieldsOf<T extends FieldValues>(
  fields: FieldConfig<T>[],
  values: T,
): AiFormField[] {
  const out: AiFormField[] = []
  for (const f of fields) {
    if (f.hidden?.(values) || f.disabled || f.render || f.remote) continue
    const kind = KIND[f.type ?? 'input']
    if (!kind) continue
    const label = textOf(f.label).trim() || undefined
    const description =
      textOf(typeof f.description === 'function' ? f.description(values) : f.description).trim() ||
      undefined
    const field: AiFormField = { name: f.name, kind, label, description }
    if (kind === 'select') {
      const options = (f.options ?? [])
        .filter((o) => !o.disabled)
        .map((o) => ({ value: o.value, label: textOf(o.label).trim() || o.code || undefined }))
      if (!options.length) continue
      field.options = options
    }
    out.push(field)
  }
  return out
}

/** list 类型的「AI 读取」交给 AI 的项目：按行显示 / 禁用的条件不适用（读取的是新的行） */
export function listAiFields(itemFields: ListItemField[]): AiFormField[] {
  return aiFieldsOf(
    itemFields.map((f) => ({ ...f, hidden: undefined, disabled: undefined }) as FieldConfig),
    {},
  )
}
