import type { CellData, Column, RowData } from '@tanstack/react-table'
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react'
import { cn } from '../../lib/utils'
import type { DataTableFeatures } from './features'

interface Props<TData extends RowData, TValue extends CellData> {
  column: Column<DataTableFeatures, TData, TValue>
  title: string
  className?: string
}

/** 可点击排序的表头：无 → 升序 → 降序 → 无 */
export function DataTableColumnHeader<TData extends RowData, TValue extends CellData>({
  column,
  title,
  className,
}: Props<TData, TValue>) {
  if (!column.getCanSort()) return <span className={className}>{title}</span>
  const sorted = column.getIsSorted()
  const Icon = sorted === 'asc' ? ArrowUpIcon : sorted === 'desc' ? ArrowDownIcon : ArrowUpDownIcon
  return (
    <button
      type="button"
      className={cn(
        '-ml-1 inline-flex items-center gap-1 rounded px-1 hover:text-foreground',
        className,
      )}
      onClick={column.getToggleSortingHandler()}
    >
      {title}
      <Icon className={cn('size-3.5', !sorted && 'opacity-40')} />
    </button>
  )
}
