import type { RowData, Table } from '@tanstack/react-table'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from 'lucide-react'
import { Button } from '../../ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { useTranslation } from 'react-i18next'
import type { DataTableFeatures } from './features'

interface Props<TData extends RowData> {
  table: Table<DataTableFeatures, TData>
  total: number
  pageSizeOptions?: number[]
}

export function DataTablePagination<TData extends RowData>({
  table,
  total,
  pageSizeOptions = [10, 20, 50, 100],
}: Props<TData>) {
  const { t } = useTranslation()
  const { pageIndex, pageSize } = table.atoms.pagination.get()
  const pageCount = Math.max(table.getPageCount(), 1)
  const selected = table.getSelectedRowModel().rows.length

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <div>
        {selected > 0 ? t('table.selectedSummary', { count: selected }) : ''}
        {t('table.total', { total })}
      </div>
      <div className="flex items-center gap-4">
        <div className="hidden items-center gap-2 sm:flex">
          <span className="hidden sm:inline">{t('table.perPage')}</span>
          <Select
            value={String(pageSize)}
            onValueChange={(v) => table.setPagination({ pageIndex: 0, pageSize: Number(v) })}
          >
            <SelectTrigger size="sm" className="w-20" aria-label={t('table.pageSize')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {pageSizeOptions.map((s) => (
                <SelectItem key={s} value={String(s)}>
                  {s}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <span>{t('table.pageOf', { page: pageIndex + 1, pageCount })}</span>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            className="hidden sm:inline-flex"
            aria-label={t('table.firstPage')}
            onClick={() => table.setPageIndex(0)}
            disabled={!table.getCanPreviousPage()}
          >
            <ChevronsLeftIcon />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t('table.prevPage')}
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
          >
            <ChevronLeftIcon />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label={t('table.nextPage')}
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
          >
            <ChevronRightIcon />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            className="hidden sm:inline-flex"
            aria-label={t('table.lastPage')}
            onClick={() => table.setPageIndex(pageCount - 1)}
            disabled={!table.getCanNextPage()}
          >
            <ChevronsRightIcon />
          </Button>
        </div>
      </div>
    </div>
  )
}
