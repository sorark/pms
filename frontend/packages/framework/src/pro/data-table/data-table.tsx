import {
  flexRender,
  useTable,
  type RowData,
  type RowSelectionState,
  type SortingState,
  type Updater,
  type ColumnVisibilityState,
} from '@tanstack/react-table'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Checkbox } from '../../ui/checkbox'
import { Skeleton } from '../../ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../ui/table'
import { cn } from '../../lib/utils'
import { useIsMobile } from '../../core/hooks/use-media-query'
import { useAccess } from '../../core/hooks/use-access'
import { DataTableCards, DataTableSortSelect } from './data-table-cards'
import { DataTablePagination } from './data-table-pagination'
import { DataTableViewOptions } from './data-table-view-options'
import { dataTableFeatures, type DataTableColumnDef } from './features'

export interface PaginationValue {
  page: number
  pageSize: number
}

export interface DataTableProps<TData extends RowData> {
  columns: DataTableColumnDef<TData>[]
  data: TData[]
  /** 行唯一标识，默认取 row.id */
  rowKey?: keyof TData | ((row: TData) => string)
  loading?: boolean
  /**
   * 服务端分页：传入 total + pagination + onPaginationChange。
   * 不传 total 则为客户端分页。
   */
  total?: number
  pagination?: PaginationValue
  onPaginationChange?: (value: PaginationValue) => void
  pageSizeOptions?: number[]
  /**
   * 是否分页，默认 true。行数有限、需要一览全部的表（如一个月的每一天）设为 false：
   * 显示全部行，不显示分页栏（不能与服务端分页同时使用）
   */
  paginate?: boolean
  /**
   * 表格的最大高度（如 '70vh'）：超出时在表格内部滚动，表头固定。与 paginate={false} 一起用于行多的一览
   */
  maxHeight?: string
  /** 受控排序（服务端排序时传入） */
  sorting?: SortingState
  onSortingChange?: (sorting: SortingState) => void
  /** 开启行选择 */
  selectable?: boolean
  onSelectionChange?: (rows: TData[]) => void
  /** 工具栏左侧（批量操作等） */
  toolbar?: ReactNode
  /** 显示“列设置”按钮 */
  columnToggle?: boolean
  emptyText?: ReactNode
  /**
   * 手机上（宽度 < 768px）的显示方式：默认 'cards' 每行一张卡片；
   * 'table' 保持表格（横向滚动），适合列很少的表。卡片内容由列的 meta.mobile 控制。
   */
  mobileLayout?: 'cards' | 'table'
  className?: string
}

const alignClass = (align?: 'left' | 'center' | 'right') =>
  align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : undefined

const apply = <T,>(updater: Updater<T>, prev: T) =>
  typeof updater === 'function' ? (updater as (p: T) => T)(prev) : updater

export function DataTable<TData extends RowData>({
  columns,
  data,
  rowKey = 'id' as keyof TData,
  loading,
  total,
  pagination,
  onPaginationChange,
  pageSizeOptions,
  paginate = true,
  maxHeight,
  sorting: sortingProp,
  onSortingChange,
  selectable,
  onSelectionChange,
  toolbar,
  columnToggle = true,
  emptyText,
  mobileLayout = 'cards',
  className,
}: DataTableProps<TData>) {
  const { t } = useTranslation()
  const cards = useIsMobile() && mobileLayout === 'cards'
  const can = useAccess()
  // 无权限的列（如只读用户的操作列）不显示
  const permitted = columns.filter((c) => {
    const p = c.meta?.permission
    return !p || (Array.isArray(p) ? p : [p]).some((x) => can(x))
  })
  const serverSide = total !== undefined
  const [innerSorting, setInnerSorting] = useState<SortingState>([])
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>({})
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})
  const [innerPagination, setInnerPagination] = useState({ pageIndex: 0, pageSize: 10 })

  const sorting = sortingProp ?? innerSorting
  const paginationState = !paginate
    ? { pageIndex: 0, pageSize: Math.max(data.length, 1) }
    : serverSide && pagination
      ? { pageIndex: pagination.page - 1, pageSize: pagination.pageSize }
      : innerPagination

  const getRowId = (row: TData, index: number) =>
    typeof rowKey === 'function' ? rowKey(row) : String(row[rowKey] ?? index)

  const selectColumn: DataTableColumnDef<TData> = {
    id: '__select',
    meta: { width: 40 },
    enableSorting: false,
    enableHiding: false,
    header: ({ table }) => (
      <Checkbox
        aria-label={t('table.selectAll')}
        checked={
          table.getIsAllPageRowsSelected() ||
          // v9：getIsSome* 表示“至少一行”，需排除全选
          (table.getIsSomePageRowsSelected() && 'indeterminate')
        }
        onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        aria-label={t('table.selectRow')}
        checked={row.getIsSelected()}
        onCheckedChange={(v) => row.toggleSelected(!!v)}
      />
    ),
  }

  const table = useTable({
    features: dataTableFeatures,
    data,
    columns: selectable ? [selectColumn, ...permitted] : permitted,
    getRowId,
    state: { sorting, columnVisibility, rowSelection, pagination: paginationState },
    onSortingChange: (updater) => {
      const next = apply(updater, sorting)
      if (onSortingChange) onSortingChange(next)
      else setInnerSorting(next)
    },
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: (updater) => {
      const next = apply(updater, rowSelection)
      setRowSelection(next)
      onSelectionChange?.(data.filter((row, i) => next[getRowId(row, i)]))
    },
    onPaginationChange: (updater) => {
      const next = apply(updater, paginationState)
      if (serverSide) onPaginationChange?.({ page: next.pageIndex + 1, pageSize: next.pageSize })
      else setInnerPagination(next)
    },
    manualPagination: serverSide,
    manualSorting: !!onSortingChange,
    rowCount: total,
    enableRowSelection: selectable,
  })

  const colCount = table.getVisibleLeafColumns().length

  return (
    <div className={cn('space-y-3', className)}>
      {(toolbar || columnToggle || cards) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">{toolbar}</div>
          {cards ? (
            <DataTableSortSelect table={table} />
          ) : (
            columnToggle && <DataTableViewOptions table={table} />
          )}
        </div>
      )}
      {cards ? (
        <DataTableCards
          table={table}
          loading={loading}
          emptyText={emptyText}
          selectable={selectable}
        />
      ) : (
        <div
          className={cn(
            'rounded-lg border bg-card',
            // 内部滚动：外层容器纵横滚动（表格自带的横向滚动容器会使表头无法固定）
            maxHeight
              ? 'overflow-auto [&_[data-slot=table-container]]:overflow-visible'
              : 'overflow-hidden',
          )}
          style={maxHeight ? { maxHeight } : undefined}
        >
          <Table>
            <TableHeader
              className={cn(
                maxHeight
                  ? 'sticky top-0 z-10 bg-muted shadow-[0_1px_0_var(--color-border)]'
                  : 'bg-muted/50',
              )}
            >
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id}>
                  {hg.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      style={{ width: header.column.columnDef.meta?.width }}
                      className={cn(
                        'whitespace-nowrap',
                        alignClass(header.column.columnDef.meta?.align),
                      )}
                    >
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {loading && !data.length ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: colCount }).map((_, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : table.getRowModel().rows.length ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() && 'selected'}
                    className={cn(loading && 'opacity-60')}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={alignClass(cell.column.columnDef.meta?.align)}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={colCount} className="h-32 text-center text-muted-foreground">
                    {emptyText ?? t('table.empty')}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
      {paginate && (
        <DataTablePagination
          table={table}
          total={total ?? data.length}
          pageSizeOptions={pageSizeOptions}
        />
      )}
    </div>
  )
}
