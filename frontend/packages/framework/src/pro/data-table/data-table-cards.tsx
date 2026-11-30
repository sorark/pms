import { flexRender, type Column, type RowData, type Table } from '@tanstack/react-table'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NativeSelect, NativeSelectOption } from '../../ui/native-select'
import { Skeleton } from '../../ui/skeleton'
import { cn } from '../../lib/utils'
import type { DataTableFeatures } from './features'

type Col<TData extends RowData> = Column<DataTableFeatures, TData>

/** 列标题：优先 meta.title，其次字符串形式的 header */
function columnTitle<TData extends RowData>(column: Col<TData>): string {
  const { meta, header } = column.columnDef
  return meta?.title ?? (typeof header === 'string' ? header : column.id)
}

/** 按 meta.mobile 把可见列分为标题、字段、操作三组 */
function layout<TData extends RowData>(columns: Col<TData>[]) {
  const data = columns.filter((c) => c.id !== '__select')
  const role = (c: Col<TData>) =>
    c.columnDef.meta?.mobile ?? (c.id === 'actions' ? 'actions' : undefined)
  const title = data.find((c) => role(c) === 'title') ?? data.find((c) => role(c) === undefined)
  return {
    title,
    fields: data.filter((c) => c !== title && role(c) === undefined),
    actions: data.filter((c) => role(c) === 'actions'),
  }
}

interface Props<TData extends RowData> {
  table: Table<DataTableFeatures, TData>
  loading?: boolean
  emptyText?: ReactNode
  /** 行选择的复选框（与表格模式共用同一列定义） */
  selectable?: boolean
}

/** 手机上的 DataTable：每行一张卡片，「列名：值」纵向排列，操作按钮在底部 */
export function DataTableCards<TData extends RowData>({
  table,
  loading,
  emptyText,
  selectable,
}: Props<TData>) {
  const { t } = useTranslation()
  const { title, fields, actions } = layout(table.getVisibleLeafColumns())
  const rows = table.getRowModel().rows

  if (loading && !rows.length) {
    return (
      <div className="divide-y rounded-lg border bg-card">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="space-y-2 p-4">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        ))}
      </div>
    )
  }
  if (!rows.length) {
    return (
      <div className="flex h-32 items-center justify-center rounded-lg border bg-card text-sm text-muted-foreground">
        {emptyText ?? t('table.empty')}
      </div>
    )
  }

  return (
    <ul className={cn('divide-y rounded-lg border bg-card', loading && 'opacity-60')}>
      {rows.map((row) => {
        const cells = new Map(row.getVisibleCells().map((c) => [c.column.id, c]))
        const render = (col: Col<TData>) => {
          const cell = cells.get(col.id)
          return cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null
        }
        const select = cells.get('__select')
        return (
          <li
            key={row.id}
            data-slot="data-table-card"
            data-state={row.getIsSelected() ? 'selected' : undefined}
            className="space-y-2 p-4 data-[state=selected]:bg-muted/50"
          >
            {(title || selectable) && (
              <div className="flex items-start gap-3">
                {selectable && select && (
                  <div className="pt-0.5">
                    {flexRender(select.column.columnDef.cell, select.getContext())}
                  </div>
                )}
                {title && (
                  <div className="min-w-0 flex-1 font-medium break-words">{render(title)}</div>
                )}
              </div>
            )}
            {fields.length > 0 && (
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                {fields.map((col) => (
                  <div key={col.id} className="contents">
                    <dt className="text-muted-foreground">{columnTitle(col)}</dt>
                    <dd className="break-words">{render(col)}</dd>
                  </div>
                ))}
              </dl>
            )}
            {actions.length > 0 && (
              <div className="-mb-1 flex flex-wrap justify-end gap-1">
                {actions.map((col) => (
                  <div key={col.id}>{render(col)}</div>
                ))}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** 卡片模式下没有表头，用下拉框选择排序 */
export function DataTableSortSelect<TData extends RowData>({
  table,
}: {
  table: Table<DataTableFeatures, TData>
}) {
  const { t } = useTranslation()
  const sortable = table.getAllLeafColumns().filter((c) => c.getCanSort())
  if (!sortable.length) return null
  const [current] = table.atoms.sorting.get()
  const value = current ? `${current.id}.${current.desc ? 'desc' : 'asc'}` : ''
  return (
    <NativeSelect
      size="sm"
      aria-label={t('table.sortBy')}
      value={value}
      onChange={(e) => {
        const [id, dir] = e.target.value.split('.')
        table.setSorting(id ? [{ id, desc: dir === 'desc' }] : [])
      }}
    >
      <NativeSelectOption value="">{t('table.sortDefault')}</NativeSelectOption>
      {sortable.flatMap((c) => [
        <NativeSelectOption key={`${c.id}.asc`} value={`${c.id}.asc`}>
          {t('table.sortAsc', { title: columnTitle(c) })}
        </NativeSelectOption>,
        <NativeSelectOption key={`${c.id}.desc`} value={`${c.id}.desc`}>
          {t('table.sortDesc', { title: columnTitle(c) })}
        </NativeSelectOption>,
      ])}
    </NativeSelect>
  )
}
