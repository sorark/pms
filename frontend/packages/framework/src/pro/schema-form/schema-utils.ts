import type { z } from 'zod'
import type { FieldConfig, ListItemField } from './types'

interface ZodLike {
  shape?: Record<string, ZodLike>
  def?: { type?: string; in?: unknown; innerType?: unknown; element?: unknown }
  safeParse?: (v: unknown) => { success: boolean }
}

/** 去掉 optional / nullable / default / pipe（取输入端）等外层 */
function unwrap(schema: unknown): ZodLike | undefined {
  let s = schema as ZodLike | undefined
  for (;;) {
    const def = s?.def
    if (def?.type === 'pipe') s = def.in as ZodLike
    else if (def?.type === 'optional' || def?.type === 'nullable' || def?.type === 'default')
      s = def.innerType as ZodLike
    else return s
  }
}

/** 字段对应的 zod schema（顶层字段；对象外层有 transform/pipe 时取输入端） */
export function fieldSchema(schema: unknown, name: string): z.ZodType | undefined {
  return unwrap(schema)?.shape?.[name] as z.ZodType | undefined
}

/** list 字段（z.array(z.object(...))）的行 schema */
export function listItemSchema(schema: unknown, name: string): unknown {
  const array = unwrap(fieldSchema(schema, name))
  return array?.def?.type === 'array' ? array.def.element : undefined
}

/** 按 schema 推断是否必填：控件的「空值」校验不通过即为必填 */
export function isRequired(schema: unknown, config: FieldConfig | ListItemField): boolean {
  if (config.render || config.type === 'checkbox' || config.type === 'switch') return false
  if (config.type === 'list') return false
  const s = fieldSchema(schema, config.name) as ZodLike | undefined
  if (!s?.safeParse) return false
  const empty = config.type === 'number' ? undefined : ''
  return !s.safeParse(empty).success
}

/** 后台 fieldErrors 的字段名（`lines[0].unitPrice`）转为表单字段名（`lines.0.unitPrice`） */
export const toFieldPath = (name: string) => name.replace(/\[(\d+)\]/g, '.$1')
