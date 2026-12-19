import type { Column, RowData } from '@tanstack/react-table'
import type { DataTableFeatures } from './features'

/** 列标题（列设置菜单、手机卡片共用）：优先 meta.title，其次字符串形式的 header，都没有时为列 ID */
export function columnTitle<TData extends RowData>(
  column: Column<DataTableFeatures, TData>,
): string {
  const { meta, header } = column.columnDef
  return meta?.title ?? (typeof header === 'string' ? header : column.id)
}
