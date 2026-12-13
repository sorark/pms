import { createFileRoute, Link } from '@tanstack/react-router'
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { requireAuth } from '@sorark/raku/core'
import {
  ConfirmButton,
  DataTable,
  ModalForm,
  PageContainer,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Badge } from '@sorark/raku/ui/badge'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { useWorktimeLabels } from '@/components/worktime/use-worktime-labels'
import { useLeave, useLeaveGrantWrites } from '@/services/leave'
import { leaveGrantSchema, type LeaveDetail, type LeaveGrant } from '@/types/leave'

/** 社員の年休：本人（作業時間の画面から）または leave:view。付与の追加・調整は leave:edit */
export const Route = createFileRoute('/_layout/leaves/$employeeId')({
  beforeLoad: requireAuth,
  component: LeavePage,
})

/** 30.0 → 30、2.5 → 2.5 */
const days = (d: string) => String(Number(d))
type Usage = LeaveDetail['usages'][number]

function LeavePage() {
  const { t } = useTranslation()
  const { employeeId } = Route.useParams()
  const { data, isPending } = useLeave(employeeId)
  return (
    <PageContainer
      title={data ? t('leave.employeeTitle', { name: data.employeeName }) : t('leave.title')}
      description={t('leave.description')}
    >
      {isPending ? <Skeleton className="h-96" /> : data && <LeaveView leave={data} />}
    </PageContainer>
  )
}

function LeaveView({ leave }: { leave: LeaveDetail }) {
  const { t } = useTranslation()
  const { categoryLabel } = useWorktimeLabels()
  const { add, update, remove } = useLeaveGrantWrites(leave.employeeId)
  /** null = 关闭；'new' = 手动付与 */
  const [editing, setEditing] = useState<LeaveGrant | 'new' | null>(null)
  const current = editing && editing !== 'new' ? editing : undefined
  type Key =
    | 'granted'
    | 'used'
    | 'pending'
    | 'remaining'
    | 'nextGrant'
    | 'hireDate'
    | 'grantDate'
    | 'expireDate'
    | 'days'
    | 'kind'
    | 'note'
    | 'date'
    | 'category'
    | 'status'
    | 'month'
  const f = (k: Key) => t(`leave.fields.${k}`)

  if (!leave.eligible)
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          {t('leave.notEligible')}
        </CardContent>
      </Card>
    )

  const b = leave.balance
  const stat = (label: string, value: string, strong?: boolean) => (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={strong ? 'text-2xl font-semibold tabular-nums' : 'text-lg tabular-nums'}>
        {value}
      </p>
    </div>
  )

  const grantColumns: DataTableColumnDef<LeaveGrant>[] = [
    { accessorKey: 'grantDate', header: f('grantDate'), meta: { mobile: 'title' } },
    {
      id: 'expireDate',
      header: f('expireDate'),
      cell: ({ row }) => (
        <span className={row.original.expired ? 'text-muted-foreground line-through' : undefined}>
          {row.original.expireDate}
        </span>
      ),
    },
    {
      id: 'days',
      header: f('days'),
      meta: { align: 'right' },
      cell: ({ row }) => days(row.original.days),
    },
    {
      id: 'used',
      header: f('used'),
      meta: { align: 'right' },
      cell: ({ row }) => days(row.original.usedDays),
    },
    {
      id: 'remaining',
      header: f('remaining'),
      meta: { align: 'right' },
      cell: ({ row }) =>
        row.original.expired ? (
          <Badge variant="outline">{t('leave.expired')}</Badge>
        ) : (
          days(row.original.remainingDays)
        ),
    },
    {
      id: 'kind',
      header: f('kind'),
      cell: ({ row }) => t(`leave.kinds.${row.original.kind}`),
    },
    {
      id: 'note',
      header: f('note'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) => row.original.note ?? '',
    },
  ]
  if (leave.editable)
    grantColumns.push({
      id: 'actions',
      header: t('common.actions'),
      meta: { width: 100, mobile: 'actions' },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('leave.editGrant')}
            onClick={() => setEditing(row.original)}
          >
            <PencilIcon />
          </Button>
          {row.original.kind === 'manual' && (
            <ConfirmButton
              variant="ghost"
              size="icon-sm"
              aria-label={t('common.delete')}
              danger
              title={t('leave.deleteConfirm', {
                date: row.original.grantDate,
                days: days(row.original.days),
              })}
              onConfirm={() => remove.mutateAsync(row.original)}
            >
              <Trash2Icon className="text-destructive" />
            </ConfirmButton>
          )}
        </div>
      ),
    })

  const usageColumns: DataTableColumnDef<Usage>[] = [
    { accessorKey: 'date', header: f('date'), meta: { mobile: 'title' } },
    {
      id: 'category',
      header: f('category'),
      cell: ({ row }) => categoryLabel(row.original.category),
    },
    {
      id: 'days',
      header: f('days'),
      meta: { align: 'right' },
      cell: ({ row }) => days(row.original.days),
    },
    {
      id: 'status',
      header: f('status'),
      cell: ({ row }) =>
        row.original.approved ? (
          <Badge variant="secondary">{t('leave.approved')}</Badge>
        ) : (
          <Badge variant="outline">{t('leave.notApproved')}</Badge>
        ),
    },
    {
      id: 'month',
      header: f('month'),
      cell: ({ row }) => (
        <Link
          to="/worktime"
          search={{ month: row.original.month }}
          className="text-primary hover:underline"
        >
          {row.original.month}
        </Link>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid grid-cols-2 gap-4 md:grid-cols-5" data-testid="leave-balance">
          {stat(f('remaining'), t('leave.daysValue', { days: days(b.remaining) }), true)}
          {stat(f('granted'), t('leave.daysValue', { days: days(b.granted) }))}
          {stat(f('used'), t('leave.daysValue', { days: days(b.used) }))}
          {stat(f('pending'), t('leave.daysValue', { days: days(b.pending) }))}
          {stat(
            f('nextGrant'),
            leave.nextGrantDate
              ? t('leave.nextGrantText', {
                  date: leave.nextGrantDate,
                  days: days(leave.nextGrantDays ?? '0'),
                })
              : '-',
          )}
        </CardContent>
      </Card>
      <Card className="gap-4">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>{t('leave.grants')}</CardTitle>
          {leave.editable && (
            <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
              <PlusIcon />
              {t('leave.addGrant')}
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <DataTable
            columns={grantColumns}
            data={leave.grants}
            paginate={false}
            columnToggle={false}
          />
        </CardContent>
      </Card>
      <Card className="gap-4">
        <CardHeader>
          <CardTitle>{t('leave.usages')}</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={usageColumns}
            data={leave.usages}
            rowKey={(r) => `${r.date}-${r.category}`}
            paginate={false}
            maxHeight="50vh"
            columnToggle={false}
            emptyText={t('leave.usagesEmpty')}
          />
        </CardContent>
      </Card>

      <ModalForm
        title={current ? t('leave.editGrant') : t('leave.addGrant')}
        description={t('leave.addGrantHint')}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        schema={leaveGrantSchema}
        fields={[
          {
            name: 'grantDate',
            label: f('grantDate'),
            type: 'date',
            disabled: current?.kind === 'auto',
          },
          { name: 'days', label: f('days'), type: 'number' },
          { name: 'note', label: f('note') },
        ]}
        defaultValues={
          current
            ? {
                grantDate: current.grantDate,
                days: days(current.days),
                note: current.note ?? '',
                version: current.version,
              }
            : { grantDate: '', days: '', note: '' }
        }
        onSubmit={(values) =>
          current ? update.mutateAsync({ id: current.id, data: values }) : add.mutateAsync(values)
        }
      />
    </div>
  )
}
