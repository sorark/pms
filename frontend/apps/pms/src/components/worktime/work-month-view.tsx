import { Link } from '@tanstack/react-router'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  PencilIcon,
  SendIcon,
  Undo2Icon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { formatDateTime } from '@sorark/raku/core'
import {
  DataTable,
  EnumTag,
  ModalForm,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { shiftMonth } from '@/components/invoice/form-values'
import { useWorkMonth, useWorkMonthActions } from '@/services/worktime'
import { hhmm, workReopenSchema, type WorkEntry, type WorkMonth } from '@/types/worktime'
import { isWeekend, useWorktimeLabels } from './use-worktime-labels'
import { WorkMonthForm } from './work-month-form'

/**
 * 作業表（社員 × 月）の表示と入力・提出。employeeId を省略すると自分の作業表（マイ作業時間）、
 * 指定すると代理入力・承認者の画面（入力・提出できるかは后台の editable、差し戻しは reopenable）
 */
export function WorkMonthView({
  month,
  employeeId,
  onMonthChange,
  notFound,
}: {
  month: string
  employeeId?: string
  onMonthChange: (month: string) => void
  /** 作業表を読めなかったとき（社員が紐付いていない等）の表示 */
  notFound?: (error: unknown) => React.ReactNode
}) {
  const { t } = useTranslation()
  const { data: wm, isPending, error } = useWorkMonth(month, employeeId)
  const [editing, setEditing] = useState(false)

  const nav = (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        aria-label={t('worktime.prevMonth')}
        disabled={editing}
        onClick={() => onMonthChange(shiftMonth(month, -1))}
      >
        <ChevronLeftIcon />
      </Button>
      <span
        className="min-w-20 text-center font-semibold tabular-nums"
        data-testid="worktime-month"
      >
        {month}
      </span>
      <Button
        variant="outline"
        size="icon"
        aria-label={t('worktime.nextMonth')}
        disabled={editing}
        onClick={() => onMonthChange(shiftMonth(month, 1))}
      >
        <ChevronRightIcon />
      </Button>
    </div>
  )

  if (isPending) return <Skeleton className="h-96" />
  if (!wm) return <>{notFound ? notFound(error) : null}</>
  return (
    <div className="space-y-4">
      <Header
        wm={wm}
        nav={nav}
        editing={editing}
        onEdit={() => setEditing(true)}
        proxy={!!employeeId}
      />
      {editing ? (
        <WorkMonthForm
          key={`${wm.employeeId}-${wm.month}-${wm.version}`}
          wm={wm}
          onDone={() => setEditing(false)}
        />
      ) : (
        <Entries wm={wm} />
      )}
    </div>
  )
}

function Header({
  wm,
  nav,
  editing,
  onEdit,
  proxy,
}: {
  wm: WorkMonth
  nav: React.ReactNode
  editing: boolean
  onEdit: () => void
  proxy: boolean
}) {
  const { t } = useTranslation()
  const { stateMap, hoursText } = useWorktimeLabels()
  const notice =
    wm.status === 'pending'
      ? t('worktime.pendingNotice')
      : wm.status === 'returned'
        ? t('worktime.returnedNotice')
        : wm.status === 'approved'
          ? t('worktime.approvedNotice', {
              by: [wm.approvedByName, wm.approvedAt && formatDateTime(wm.approvedAt)]
                .filter(Boolean)
                .join(' '),
            })
          : null
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {nav}
          <EnumTag value={wm.status} map={stateMap} />
          <span className="text-sm text-muted-foreground" data-testid="worktime-summary">
            {t('worktime.summary', { hours: hoursText(wm.totalHours), days: wm.days })}
          </span>
          {!editing && (
            <div className="ml-auto flex flex-wrap gap-2">
              {wm.approval && (
                <Button asChild variant="outline">
                  <Link to="/approvals/$id" params={{ id: wm.approval.id }}>
                    <ExternalLinkIcon />
                    {t('worktime.viewApproval')}
                  </Link>
                </Button>
              )}
              {wm.editable && (
                <Button variant="outline" onClick={onEdit}>
                  <PencilIcon />
                  {t('worktime.edit')}
                </Button>
              )}
              {wm.editable && <SubmitButton wm={wm} />}
              {wm.reopenable && <ReopenButton wm={wm} />}
            </div>
          )}
        </div>
        {notice && (
          <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
            {notice}
          </p>
        )}
        {proxy && wm.editable && (
          <p className="text-sm text-muted-foreground">
            {t('worktime.proxyNotice', { name: wm.employeeName })}
          </p>
        )}
        {wm.assignments.length === 0 && wm.editable && (
          <p className="text-sm text-muted-foreground">{t('worktime.noAssignment')}</p>
        )}
        {wm.updatedAt && <UpdatedInfo at={wm.updatedAt} by={wm.updatedByName} />}
      </CardContent>
    </Card>
  )
}

/** 提出（未提出）・再提出（差し戻し）：確認してから申請する */
function SubmitButton({ wm }: { wm: WorkMonth }) {
  const { t } = useTranslation()
  const { submit, resubmit } = useWorkMonthActions()
  const { hoursText } = useWorktimeLabels()
  const returned = wm.status === 'returned' && wm.approval
  const label = returned ? t('worktime.resubmit') : t('worktime.submit')
  return (
    <ModalForm
      title={returned ? t('worktime.resubmit') : t('worktime.submitTitle')}
      description={t('worktime.submitDescription', {
        month: wm.month,
        hours: hoursText(wm.totalHours),
      })}
      trigger={
        <Button>
          <SendIcon />
          {label}
        </Button>
      }
      schema={z.object({})}
      fields={[]}
      defaultValues={{}}
      submitText={label}
      onSubmit={async () => {
        if (returned && wm.approval)
          await resubmit.mutateAsync({ approvalId: wm.approval.id, version: wm.approval.version })
        else await submit.mutateAsync(wm)
        toast.success(returned ? t('worktime.resubmitted') : t('worktime.submitted'))
      }}
    />
  )
}

/** 承認済みを差し戻す（承認者）：理由は本人に通知 */
function ReopenButton({ wm }: { wm: WorkMonth }) {
  const { t } = useTranslation()
  const { reopen } = useWorkMonthActions()
  return (
    <ModalForm
      title={`${t('worktime.reopen')}：${wm.employeeName} ${wm.month}`}
      description={t('worktime.reopenDescription')}
      trigger={
        <Button variant="outline">
          <Undo2Icon />
          {t('worktime.reopen')}
        </Button>
      }
      schema={workReopenSchema}
      fields={[{ name: 'reason', label: t('worktime.reopenReason'), type: 'textarea' }]}
      defaultValues={{ version: wm.version, reason: '' }}
      submitText={t('worktime.reopen')}
      onSubmit={async (values) => {
        await reopen.mutateAsync({ id: wm.id!, data: values })
        toast.success(t('worktime.reopened'))
      }}
    />
  )
}

/** 明細の一覧（日付順）。土日は背景を変える */
export function Entries({ wm }: { wm: WorkMonth }) {
  const { t } = useTranslation()
  const { f, dateLabel, targetLabel, hoursText } = useWorktimeLabels()
  const columns: DataTableColumnDef<WorkEntry>[] = [
    {
      id: 'date',
      header: f.date,
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <span className={isWeekend(row.original.date) ? 'text-destructive' : undefined}>
          {dateLabel(row.original.date)}
        </span>
      ),
    },
    { id: 'target', header: f.category, cell: ({ row }) => targetLabel(row.original) },
    {
      id: 'time',
      header: `${f.startTime}〜${f.endTime}`,
      cell: ({ row }) => `${hhmm(row.original.startTime)}〜${hhmm(row.original.endTime)}`,
    },
    { accessorKey: 'breakMinutes', header: f.breakMinutes, meta: { align: 'right' } },
    {
      id: 'hours',
      header: f.hours,
      meta: { align: 'right' },
      cell: ({ row }) => hoursText(row.original.hours),
    },
    { accessorKey: 'note', header: f.note, cell: ({ row }) => row.original.note ?? '' },
  ]
  return (
    <Card>
      <CardContent>
        <DataTable
          columns={columns}
          data={wm.entries}
          rowKey={(r) => `${r.date}-${r.startTime}`}
          emptyText={t('worktime.empty')}
        />
      </CardContent>
    </Card>
  )
}
