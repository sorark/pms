import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useAccess } from '@sorark/raku/core'
import { DataTable, EnumTag, SectionTitle, type DataTableColumnDef } from '@sorark/raku/pro'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { useOrderWorkActuals } from '@/services/worktime'
import type { Order } from '@/types/order'
import type { OrderWorkActual } from '@/types/worktime'
import { useWorktimeLabels } from './use-worktime-labels'

/**
 * 受注詳細の「作業実績」：月 × 明細 × 要員の作業時間（作業表が承認済みかどうか）。
 * 上下割の明細は精算幅と比べて超過・不足を表示する。worktime:view / worktime:approve のある人だけ
 */
export function OrderWorkActuals({ order }: { order: Order }) {
  const can = useAccess()
  const allowed = can('worktime:view') || can('worktime:approve')
  return allowed ? <ActualsCard order={order} /> : null
}

function ActualsCard({ order }: { order: Order }) {
  const { t } = useTranslation()
  const can = useAccess()
  const { f, trimDecimal } = useWorktimeLabels()
  const { data = [], isFetching } = useOrderWorkActuals(order.id)
  const lineOf = (id: string) => order.lines.find((l) => l.id === id)
  const approvalMap = {
    true: { label: t('worktime.states.approved'), color: 'success' },
    false: { label: t('worktime.actuals.notApproved'), color: 'warning' },
  } as const

  // 精算幅との比較（表示だけ。精算額は請求書・仕入で後台が計算する）
  const rangeNote = (r: OrderWorkActual) => {
    const line = lineOf(r.orderLineId)
    if (line?.settlement !== 'range' || line.lowerHours == null || line.upperHours == null)
      return null
    const h = Number(r.hours)
    if (h > Number(line.upperHours))
      return t('worktime.actuals.over', { upper: trimDecimal(line.upperHours) })
    if (h < Number(line.lowerHours))
      return t('worktime.actuals.under', { lower: trimDecimal(line.lowerHours) })
    return t('worktime.actuals.within', {
      lower: trimDecimal(line.lowerHours),
      upper: trimDecimal(line.upperHours),
    })
  }

  const columns: DataTableColumnDef<OrderWorkActual>[] = [
    { accessorKey: 'month', header: f.month, meta: { title: f.month, mobile: 'title' } },
    {
      id: 'line',
      header: f.orderLine,
      meta: { title: f.orderLine },
      cell: ({ row }) => lineOf(row.original.orderLineId)?.item ?? '-',
    },
    {
      id: 'employee',
      header: f.employee,
      meta: { title: f.employee },
      cell: ({ row }) =>
        can('worktime:view') ? (
          <Link
            to="/worktimes/$employeeId"
            params={{ employeeId: row.original.employeeId }}
            search={{ month: row.original.month }}
            className="text-primary hover:underline"
          >
            {row.original.employeeCode} {row.original.employeeName}
          </Link>
        ) : (
          `${row.original.employeeCode} ${row.original.employeeName}`
        ),
    },
    {
      accessorKey: 'hours',
      header: f.hours,
      meta: { title: f.hours, align: 'right' },
      cell: ({ row }) => {
        const note = rangeNote(row.original)
        return (
          <span className="whitespace-nowrap">
            {t('worktime.hours', { hours: trimDecimal(row.original.hours) })}
            {note && <span className="block text-xs text-muted-foreground">{note}</span>}
          </span>
        )
      },
    },
    {
      accessorKey: 'approved',
      header: f.status,
      meta: { title: f.status },
      cell: ({ row }) => (
        <EnumTag value={String(row.original.approved) as 'true' | 'false'} map={approvalMap} />
      ),
    },
  ]

  return (
    <Card className="gap-4" data-testid="order-work-actuals">
      <CardHeader className="space-y-1.5">
        <SectionTitle as="h2" className="text-base">
          {t('worktime.actuals.title')}
        </SectionTitle>
        <CardDescription>{t('worktime.actuals.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={columns}
          data={data}
          loading={isFetching}
          rowKey={(r) => `${r.month}-${r.orderLineId}-${r.employeeId}`}
          emptyText={t('worktime.actuals.empty')}
        />
      </CardContent>
    </Card>
  )
}

/**
 * 請求書・仕入の明細：対象月の承認済み作業時間。入力した稼働時間（時間単位の明細は数量）と違えば注意を表示する
 */
export function ApprovedHours({
  approved,
  entered,
}: {
  approved?: string | null
  entered?: string | null
}) {
  const { t } = useTranslation()
  const { trimDecimal } = useWorktimeLabels()
  if (approved == null) return null
  const differs = entered == null || entered === '' || Number(entered) !== Number(approved)
  return (
    <span
      className={`block text-xs ${differs ? 'text-warning' : 'text-muted-foreground'}`}
      data-testid="approved-hours"
    >
      {t('worktime.actuals.approvedHours', { hours: trimDecimal(approved) })}
      {differs && `（${t('worktime.actuals.differs')}）`}
    </span>
  )
}
