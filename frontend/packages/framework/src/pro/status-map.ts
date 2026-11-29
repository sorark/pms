import type { ReactNode } from 'react'

export type TagColor = 'default' | 'primary' | 'success' | 'warning' | 'error'

/** 枚举值 → { 文案, 颜色 }，表格标签与下拉选项共用一份定义 */
export type StatusMap<V extends string> = Record<V, { label: ReactNode; color: TagColor }>

/** 由 StatusMap 生成下拉选项 */
export function mapToOptions<V extends string>(map: StatusMap<V>) {
  return (Object.keys(map) as V[]).map((value) => ({ value, label: map[value].label }))
}
