import { Amount, DataTable, EnumTag, type DataTableColumnDef } from '@sorark/raku/pro'
import type { Expense, ExpenseLine } from '@/types/expense'
import { useExpenseLabels } from './use-expense-labels'

/** 経費精算の明細（詳細画面・承認画面で共用）。下に合計 */
export function ExpenseLines({ expense }: { expense: Expense }) {
  const { f, lf, categoryMap } = useExpenseLabels()
  const columns: DataTableColumnDef<ExpenseLine>[] = [
    { accessorKey: 'expenseDate', header: lf.expenseDate },
    {
      id: 'category',
      header: lf.category,
      cell: ({ row }) => <EnumTag value={row.original.category} map={categoryMap} />,
    },
    { accessorKey: 'description', header: lf.description, meta: { mobile: 'title' } },
    { id: 'payee', header: lf.payee, cell: ({ row }) => row.original.payee ?? '-' },
    {
      id: 'amount',
      header: lf.amount,
      meta: { align: 'right' },
      cell: ({ row }) => <Amount value={row.original.amount} currency={expense.currency} />,
    },
    {
      id: 'order',
      header: lf.order,
      meta: { mobile: 'hidden' },
      cell: ({ row }) =>
        row.original.orderNumber ? (
          <span title={row.original.orderTitle ?? undefined}>
            {row.original.orderNumber} {row.original.orderTitle}
          </span>
        ) : (
          '-'
        ),
    },
    {
      id: 'project',
      header: lf.project,
      meta: { mobile: 'hidden' },
      cell: ({ row }) =>
        row.original.projectNumber ? (
          <span>
            {row.original.projectNumber} {row.original.projectName}
          </span>
        ) : (
          '-'
        ),
    },
    {
      id: 'note',
      header: lf.note,
      meta: { mobile: 'hidden' },
      cell: ({ row }) => row.original.note ?? '-',
    },
  ]
  return (
    <div className="space-y-2">
      <DataTable columns={columns} data={expense.lines} />
      <p className="text-right text-sm">
        {f.totalAmount}{' '}
        <Amount
          value={expense.totalAmount}
          currency={expense.currency}
          className="text-lg font-semibold"
        />
      </p>
    </div>
  )
}
