import type { SortingState } from '@tanstack/react-table'
import { createFileRoute, Link } from '@tanstack/react-router'
import { PlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { useAccess } from '@sorark/raku/core'
import {
  Amount,
  DataTable,
  DataTableColumnHeader,
  EnumTag,
  mapToOptions,
  PageContainer,
  SearchForm,
  UpdatedInfo,
  type DataTableColumnDef,
  type SearchField,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { useExpenseLabels } from '@/components/expense/use-expense-labels'
import { useDepts } from '@/services/organization'
import { expenseHooks } from '@/services/expenses'
import { deptOptions } from '@/types/dept'
import { EXPENSE_STATES, type Expense } from '@/types/expense'

const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  status: z.enum(EXPENSE_STATES).optional().catch(undefined),
  mine: z.enum(['true']).optional().catch(undefined),
})
type ExpenseSearch = z.infer<typeof searchSchema>

/** 経費精算は全員が使う（本人の分は権限不要）。参照権限があれば全員の分 */
export const Route = createFileRoute('/_layout/expenses/')({
  validateSearch: (search: Record<string, unknown>): ExpenseSearch => searchSchema.parse(search),
  component: ExpensesPage,
})

const EMPTY: Expense[] = []

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = sort?.split('.') ?? []
  return id ? [{ id, desc: dir === 'desc' }] : []
}

function ExpensesPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 20, sort, keyword, deptId, status, mine } = search
  const can = useAccess()
  const viewAll = can('expense:view') || can('expense:approve') || can('expense:pay')
  const { data, isFetching } = expenseHooks.useList({
    page,
    pageSize,
    sort,
    keyword,
    deptId,
    status,
    mine: mine === 'true' || undefined,
  })
  const { data: depts } = useDepts()
  const { f, stateMap, periodText } = useExpenseLabels()

  const setSearch = (patch: Partial<ExpenseSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<Expense>[] = [
    {
      accessorKey: 'number',
      meta: { title: f.number },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.number} />,
      cell: ({ row }) => (
        <Link
          to="/expenses/$id"
          params={{ id: row.original.id }}
          className="font-medium text-primary hover:underline"
        >
          {row.original.number}
        </Link>
      ),
    },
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
      title={t('expense.title')}
      description={t('expense.description')}
      extra={
        <Button asChild>
          <Link to="/expenses/new">
            <PlusIcon />
            {t('expense.create')}
          </Link>
        </Button>
      }
    >
      <SearchForm
        fields={[
          { name: 'keyword', label: t('expense.keyword') },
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
              ] satisfies SearchField[])
            : []),
        ]}
        values={{ keyword, status, deptId, mine }}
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
      />
    </PageContainer>
  )
}
