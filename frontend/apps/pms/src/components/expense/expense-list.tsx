import type { SortingState } from '@tanstack/react-table'
import { Link } from '@tanstack/react-router'
import { BanknoteIcon, FileDownIcon, PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useAccess } from '@sorark/raku/core'
import {
  Amount,
  DataTable,
  DataTableColumnHeader,
  EnumTag,
  mapToOptions,
  ModalForm,
  PageContainer,
  SearchForm,
  UpdatedInfo,
  type DataTableColumnDef,
  type SearchField,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { useExpenseLabels } from '@/components/expense/use-expense-labels'
import { useDepts } from '@/services/organization'
import { downloadExpenseZengin, expenseHooks, useExpenseActions } from '@/services/expenses'
import { deptOptions } from '@/types/dept'
import { tokyoToday } from '@/components/supplier-payment/form-values'
import { expensePaySchema, type Expense } from '@/types/expense'
import { EXPENSE_PATHS } from './paths'
import type { ExpenseSearch } from './search'

const EMPTY: Expense[] = []

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = sort?.split('.') ?? []
  return id ? [{ id, desc: dir === 'desc' }] : []
}

/**
 * 経費精算・旅費交通費精算の一覧（mode = 種類）と、経理の「精算の支払」（mode = payment：両方の種類、確認済みを選んで
 * 支払登録、支払済みを選んで全銀データ。全銀データは申請者ごとに合計するので、経費と旅費を一緒に選ぶと 1 件の振込になる）。
 * 本人の分は権限不要、参照権限があれば全員の分
 */
export function ExpenseList({
  mode,
  search,
  onSearch,
}: {
  mode: 'expense' | 'travel' | 'payment'
  search: ExpenseSearch
  onSearch: (patch: Partial<ExpenseSearch>) => void
}) {
  const { t } = useTranslation()
  const { page = 1, pageSize = 20, sort, keyword, deptId, status, mine, paidOn } = search
  const kind = mode === 'payment' ? search.kind : mode
  const can = useAccess()
  const viewAll = can('expense:view') || can('expense:approve') || can('expense:pay')
  // 経理：確認済みを選んで支払登録、支払済みを選んで全銀データ（口座を見られる人だけ）
  const canPay = mode === 'payment' && can('expense:pay')
  const canZengin = canPay && can('employee:bank')
  const { pay } = useExpenseActions()
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [downloading, setDownloading] = useState(false)
  const { data, isFetching } = expenseHooks.useList({
    page,
    pageSize,
    sort,
    keyword,
    deptId,
    status,
    mine: mine === 'true' || undefined,
    paidOn,
    kind,
  })
  const { data: depts } = useDepts()
  // 選択は ID で持ち、状態は最新の一覧から取る（支払登録などで再取得した後も正しく判定する）
  const selected = (data?.list ?? EMPTY).filter((e) => selectedIds.includes(e.id))
  const payable = selected.length > 0 && selected.every((e) => e.status === 'confirmed')
  const exportable =
    selected.length > 0 &&
    selected.every((e) => e.status === 'paid' && e.paidOn === selected[0].paidOn)
  const { f, stateMap, kindMap, periodText } = useExpenseLabels()
  const setSearch = onSearch

  const columns: DataTableColumnDef<Expense>[] = [
    {
      accessorKey: 'number',
      meta: { title: f.number },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.number} />,
      cell: ({ row }) => (
        <Link
          to={EXPENSE_PATHS[row.original.kind].detail}
          params={{ id: row.original.id }}
          className="font-medium text-primary hover:underline"
        >
          {row.original.number}
        </Link>
      ),
    },
    ...(mode === 'payment'
      ? [
          {
            id: 'kind',
            header: f.kind,
            enableSorting: false,
            cell: ({ row }) => <EnumTag value={row.original.kind} map={kindMap} />,
          } satisfies DataTableColumnDef<Expense>,
        ]
      : []),
    { accessorKey: 'title', header: f.title, enableSorting: false, meta: { mobile: 'title' } },
    ...(viewAll
      ? [
          {
            id: 'employee',
            header: f.employee,
            enableSorting: false,
            cell: ({ row }) => `${row.original.employeeCode} ${row.original.employeeName}`,
          } satisfies DataTableColumnDef<Expense>,
          {
            id: 'dept',
            header: f.dept,
            enableSorting: false,
            meta: { mobile: 'hidden' },
            cell: ({ row }) => row.original.deptName ?? '-',
          } satisfies DataTableColumnDef<Expense>,
        ]
      : []),
    {
      id: 'period',
      header: f.period,
      enableSorting: false,
      cell: ({ row }) => periodText(row.original.firstDate, row.original.lastDate),
    },
    {
      accessorKey: 'totalAmount',
      meta: { title: f.totalAmount, align: 'right' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.totalAmount} />,
      cell: ({ row }) => (
        <Amount value={row.original.totalAmount} currency={row.original.currency} />
      ),
    },
    ...(viewAll
      ? [
          {
            accessorKey: 'paidOn',
            meta: { title: f.paidOn, mobile: 'hidden' },
            header: ({ column }) => <DataTableColumnHeader column={column} title={f.paidOn} />,
            cell: ({ row }) => row.original.paidOn ?? '-',
          } satisfies DataTableColumnDef<Expense>,
        ]
      : []),
    {
      id: 'status',
      header: f.status,
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.status} map={stateMap} />,
    },
    {
      accessorKey: 'updatedAt',
      meta: { title: t('common.lastUpdated'), mobile: 'hidden' },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('common.lastUpdated')} />
      ),
      cell: ({ row }) => (
        <UpdatedInfo at={row.original.updatedAt} by={row.original.updatedByName} />
      ),
    },
  ]

  return (
    <PageContainer
      title={
        mode === 'payment'
          ? t('travel.payments.title')
          : mode === 'travel'
            ? t('travel.title')
            : t('expense.title')
      }
      description={
        mode === 'payment'
          ? t('travel.payments.description')
          : mode === 'travel'
            ? t('travel.description')
            : t('expense.description')
      }
      extra={
        mode !== 'payment' && (
          <Button asChild>
            <Link to={EXPENSE_PATHS[mode].create}>
              <PlusIcon />
              {t(mode === 'travel' ? 'travel.create' : 'expense.create')}
            </Link>
          </Button>
        )
      }
    >
      <SearchForm
        fields={[
          { name: 'keyword', label: t('expense.keyword') },
          ...(mode === 'payment'
            ? ([
                { name: 'kind', label: f.kind, type: 'select', options: mapToOptions(kindMap) },
              ] satisfies SearchField[])
            : []),
          { name: 'status', label: f.status, type: 'select', options: mapToOptions(stateMap) },
          ...(viewAll
            ? ([
                {
                  name: 'deptId',
                  label: f.dept,
                  type: 'combobox',
                  options: deptOptions(depts ?? []),
                },
                {
                  name: 'mine',
                  label: f.employee,
                  type: 'select',
                  options: [{ value: 'true', label: t('expense.mineOnly') }],
                },
                { name: 'paidOn', label: f.paidOn, type: 'date' },
              ] satisfies SearchField[])
            : []),
        ]}
        values={{ keyword, status, deptId, mine, paidOn, kind: search.kind }}
        onSearch={(v) => setSearch({ ...(v as Partial<ExpenseSearch>), page: undefined })}
      />
      <DataTable
        columns={columns}
        data={data?.list ?? EMPTY}
        loading={isFetching}
        total={data?.total ?? 0}
        pagination={{ page, pageSize }}
        onPaginationChange={(p) => setSearch({ page: p.page, pageSize: p.pageSize })}
        sorting={toSorting(sort)}
        onSortingChange={(s) =>
          setSearch({
            sort: s[0] ? `${s[0].id}.${s[0].desc ? 'desc' : 'asc'}` : undefined,
            page: undefined,
          })
        }
        selectable={canPay}
        onSelectionChange={(rows) => setSelectedIds(rows.map((e) => e.id))}
        toolbar={
          canPay && (
            <div className="flex flex-wrap items-center gap-2">
              <ModalForm
                title={t('expense.pay')}
                description={t('expense.payDescription', { count: selected.length })}
                trigger={
                  <Button variant="outline" size="sm" disabled={!payable}>
                    <BanknoteIcon />
                    {t('expense.paySelected', { count: selected.length })}
                  </Button>
                }
                schema={expensePaySchema}
                fields={[{ name: 'paidOn', label: f.paidOn, type: 'date' }]}
                defaultValues={{ ids: selected.map((e) => e.id), paidOn: tokyoToday() }}
                submitText={t('expense.pay')}
                onSubmit={(v) => pay.mutateAsync({ ...v, ids: selected.map((e) => e.id) })}
              />
              {canZengin && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!exportable || downloading}
                  onClick={async () => {
                    setDownloading(true)
                    try {
                      await downloadExpenseZengin(selected)
                      toast.success(t('supplierPayment.zengin.done', { count: selected.length }))
                    } finally {
                      setDownloading(false)
                    }
                  }}
                >
                  <FileDownIcon />
                  {t('expense.zengin', { count: selected.length })}
                </Button>
              )}
              {canZengin && (
                <span className="text-xs text-muted-foreground">{t('expense.zenginHint')}</span>
              )}
            </div>
          )
        }
      />
    </PageContainer>
  )
}
