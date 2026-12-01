import { z } from 'zod'
import type { AssertEqual } from '@sorark/raku/core'
import { zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'

/** 部署（与后台 DeptResponse 一致）。扁平列表，按 parentId 组成树 */
export type Dept = Schemas['DeptResponse']

/** 编码：半角英数字、_、-（与后台 @Pattern 一致） */
export const codeSchema = z
  .string()
  .trim()
  .min(1, zodMsg('validation.required'))
  .max(20, zodMsg('validation.maxLength', { count: 20 }))
  .regex(/^[A-Za-z0-9_-]+$/, zodMsg('rules.codeFormat'))

export const nameSchema = (max: number) =>
  z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(max, zodMsg('validation.maxLength', { count: max }))

/** 并び順：0〜9999 */
export const sortSchema = z.coerce
  .number<string | number>()
  .int(zodMsg('rules.range'))
  .min(0, zodMsg('rules.range'))
  .max(9999, zodMsg('rules.range'))

export const deptFormSchema = z.object({
  /** 空字符串 = 最上位 */
  parentId: z
    .string()
    .transform((v) => v || null)
    .optional(),
  code: codeSchema,
  name: nameSchema(50),
  sort: sortSchema,
  version: z.number().nullable().optional(),
})
export type DeptFormValues = z.output<typeof deptFormSchema>

export const _contractCheck: [AssertEqual<DeptFormValues, Schemas['DeptRequest']>] = [true]

/** 部署扁平列表 → 按树的先序排列并带上层级，用于缩进显示和下拉选项 */
export function flattenDeptTree(depts: Dept[]): (Dept & { depth: number })[] {
  const children = new Map<string | null, Dept[]>()
  for (const d of depts) {
    const key = d.parentId ?? null
    children.set(key, [...(children.get(key) ?? []), d])
  }
  const out: (Dept & { depth: number })[] = []
  const walk = (parent: string | null, depth: number) => {
    const list = [...(children.get(parent) ?? [])].sort(
      (a, b) => a.sort - b.sort || a.code.localeCompare(b.code),
    )
    for (const d of list) {
      out.push({ ...d, depth })
      walk(d.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}

/** 部署的下拉选项：按树排列并缩进（code 用于搜索和对齐显示） */
export function deptOptions(depts: Dept[]) {
  return flattenDeptTree(depts).map((d) => ({
    value: d.id,
    code: d.code,
    label: `${'　'.repeat(d.depth)}${d.name}`,
    keywords: [d.name],
  }))
}
