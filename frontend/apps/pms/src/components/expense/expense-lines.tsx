import { useTranslation } from 'react-i18next'
import { Amount, DataTable, EnumTag, type DataTableColumnDef } from '@sorark/raku/pro'
import { Badge } from '@sorark/raku/ui/badge'
import type { Expense, ExpenseLine } from '@/types/expense'
import type { TravelLine } from '@/types/travel-expense'
import { useExpenseLabels } from './use-expense-labels'

/** 経費精算・旅費交通費精算の明細（詳細画面・承認画面で共用）。下に合計 */
export function ExpenseLines({ expense }: { expense: Expense }) {
  return expense.kind === 'travel' ? (
    <TravelLines expense={expense} />
  ) : (
    <GeneralLines expense={expense} />
  )
}

function Total({ expense }: { expense: Expense }) {
  const { f } = useExpenseLabels()
  return (
    <p className="text-right text-sm">
      {f.totalAmount}{' '}
      <Amount
        value={expense.totalAmount}
        currency={expense.currency}
        className="text-lg font-semibold"
      />
    </p>
  )
}

/** 受注・プロジェクトの表示（番号 名称） */
const refText = (number?: string | null, name?: string | null) =>
  number ? (
    <span>
      {number} {name}
    </span>
  ) : (
    '-'
  )

/** 旅費交通費：日付・種類・区間（交通手段・往復）・訪問先・単価・金額。宿泊費の上限超えに印 */
function TravelLines({ expense }: { expense: Expense }) {
  const { t } = useTranslation()
  const { tl, typeMap, modeMap } = useExpenseLabels()
  const over = expense.travelLines.some((l) => l.overLimit)
  const columns: DataTableColumnDef<TravelLine>[] = [
    { accessorKey: 'lineDate', header: tl.lineDate },
    {
      id: 'type',
      header: tl.type,
      cell: ({ row }) => <EnumTag value={row.original.type} map={typeMap} />,
    },
    {
      id: 'route',
      header: tl.route,
      cell: ({ row }) => {
        const l = row.original
        if (l.type !== 'transport') return '-'
        return (
          <span>
            {l.fromPlace} → {l.toPlace}
            <span className="ml-1 text-muted-foreground">
              （{l.transport ? modeMap[l.transport].label : ''}
              {l.roundTrip ? `・${tl.roundTrip}` : ''}）
            </span>
          </span>
        )
      },
    },
    { accessorKey: 'purpose', header: tl.purpose, meta: { mobile: 'title' } },
    {
      id: 'unitAmount',
      header: tl.unitAmount,
      meta: { align: 'right', mobile: 'hidden' },
      cell: ({ row }) => <Amount value={row.original.unitAmount} currency={expense.currency} />,
    },
    {
      id: 'amount',
      header: tl.amount,
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span className="inline-flex items-center gap-1">
          {row.original.overLimit && (
            <Badge variant="outline" className="border-warning text-warning">
              {t('travel.line.overLimit')}
            </Badge>
          )}
          <Amount value={row.original.amount} currency={expense.currency} />
        </span>
      ),
    },
    {
      id: 'order',
      header: tl.order,
      meta: { mobile: 'hidden' },
      cell: ({ row }) => refText(row.original.orderNumber, row.original.orderTitle),
    },
    {
      id: 'project',
      header: tl.project,
      meta: { mobile: 'hidden' },
      cell: ({ row }) => refText(row.original.projectNumber, row.original.projectName),
    },
    {
      id: 'note',
      header: tl.note,
      meta: { mobile: 'hidden' },
      cell: ({ row }) => row.original.note ?? '-',
    },
  ]
  return (
    <div className="space-y-2">
      {over && (
        <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          {t('travel.hints.overLimit')}
        </p>
      )}
      <DataTable columns={columns} data={expense.travelLines} />
      <Total expense={expense} />
    </div>
  )
}

function GeneralLines({ expense }: { expense: Expense }) {
  const { lf, categoryMap } = useExpenseLabels()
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
      <Total expense={expense} />
    </div>
  )
}
