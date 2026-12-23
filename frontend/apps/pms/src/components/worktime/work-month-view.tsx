import { Link } from '@tanstack/react-router'
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  FileTextIcon,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@sorark/raku/ui/dropdown-menu'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { monthEnd, shiftMonth } from '@/components/invoice/form-values'
import { openWorkReport, useWorkMonth, useWorkMonthActions } from '@/services/worktime'
import { hhmm, isLeave, workReopenSchema, type WorkEntry, type WorkMonth } from '@/types/worktime'
import { FileList } from '@/components/file-list'
import { StatTiles } from './stat-tiles'
import { useWorktimeLabels } from './use-worktime-labels'
import { WorkMonthForm } from './work-month-form'
import { daysOf, isHoliday } from './work-month-rows'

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
  // 入力中は上のカードに標準作業時間・休憩時間帯の入力欄を出す（作業表フォームから portal で描画）
  const [standardSlot, setStandardSlot] = useState<HTMLDivElement | null>(null)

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
        standardSlot={setStandardSlot}
        onEdit={() => setEditing(true)}
        proxy={!!employeeId}
      />
      {editing ? (
        <WorkMonthForm
          key={`${wm.employeeId}-${wm.month}-${wm.version}`}
          wm={wm}
          standardSlot={standardSlot}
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
  standardSlot,
}: {
  wm: WorkMonth
  nav: React.ReactNode
  editing: boolean
  standardSlot: (el: HTMLDivElement | null) => void
  onEdit: () => void
  proxy: boolean
}) {
  const { t } = useTranslation()
  const { f, stateMap, hoursText, daysText, shiftTitle } = useWorktimeLabels()
  const hours = (h: string) => t('worktime.hoursUnit', { hours: hoursText(h) })
  // シフト表：1 つで名称がなければ従来どおり 1 行、複数あれば「シフト名 標準作業時間…」を並べる
  const shiftLines = wm.shifts.map((s, i) => {
    const summary = t('worktime.standardSummary', {
      start: hhmm(s.start),
      end: hhmm(s.end),
      breaks:
        s.breaks.map((b) => `${hhmm(b.start)}〜${hhmm(b.end)}`).join('、') ||
        t('worktime.noBreaks'),
    })
    return wm.shifts.length > 1 || s.name ? `${shiftTitle(s.name, i)}：${summary}` : summary
  })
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
          {!editing && (
            <div className="ml-auto flex flex-wrap gap-2">
              {wm.paidLeave && (
                <Button asChild variant="ghost">
                  <Link to="/leaves/$employeeId" params={{ employeeId: wm.employeeId }}>
                    {t('worktime.leaveDetail')}
                  </Link>
                </Button>
              )}
              {wm.approval && (
                <Button asChild variant="outline">
                  <Link to="/approvals/$id" params={{ id: wm.approval.id }}>
                    <ExternalLinkIcon />
                    {t('worktime.viewApproval')}
                  </Link>
                </Button>
              )}
              {wm.id && wm.entries.length > 0 && <ReportMenu wm={wm} />}
              {wm.editable && (
                <Button variant="outline" onClick={onEdit}>
                  <PencilIcon />
                  {t('worktime.edit')}
                </Button>
              )}
              {wm.editable &&
                (wm.entries.length > 0 ? (
                  <SubmitButton wm={wm} />
                ) : (
                  // 作業がひとつもない月は提出できない（后台も 400）
                  <span title={t('worktime.submitEmpty')} tabIndex={0}>
                    <Button disabled>
                      <SendIcon />
                      {wm.status === 'returned' ? t('worktime.resubmit') : t('worktime.submit')}
                    </Button>
                  </span>
                ))}
              {wm.reopenable && <ReopenButton wm={wm} />}
            </div>
          )}
        </div>
        {!editing && (
          <>
            <StatTiles
              className="md:grid-cols-4 xl:grid-cols-8"
              testId="worktime-summary"
              items={[
                { label: f.totalHours, value: hours(wm.totalHours) },
                { label: f.days, value: t('worktime.daysUnit', { count: wm.days }) },
                { label: f.regularHours, value: hours(wm.regularHours) },
                { label: f.overtimeHours, value: hours(wm.overtimeHours) },
                { label: f.holidayHours, value: hours(wm.holidayHours) },
                {
                  label: f.utilization,
                  value: wm.utilization != null ? `${wm.utilization}%` : '—',
                  sub: t('worktime.orderHoursSub', { hours: hoursText(wm.orderHours) }),
                  title: t('worktime.utilizationHint'),
                },
                { label: f.leaveDays, value: daysText(wm.leaveDays) },
                ...(wm.paidLeave
                  ? [
                      {
                        label: t('worktime.paidLeaveLabel'),
                        value: daysText(wm.paidLeave.remaining),
                        sub: [
                          t('worktime.paidLeaveAsOf', { date: monthEnd(wm.month) }),
                          Number(wm.paidLeave.pending) > 0
                            ? t('worktime.pendingSub', { days: daysText(wm.paidLeave.pending) })
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · '),
                        testId: 'worktime-paid-leave',
                      },
                    ]
                  : []),
              ]}
            />
            <div className="text-sm text-muted-foreground" data-testid="worktime-shifts">
              {shiftLines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          </>
        )}
        {editing && <div ref={standardSlot} />}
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
        {wm.updatedAt && <UpdatedInfo at={wm.updatedAt} by={wm.updatedByName} />}
      </CardContent>
    </Card>
  )
}

/** 作業報告書 PDF：受注明細ごとの顧客提出用と、社内用（全作業） */
function ReportMenu({ wm }: { wm: WorkMonth }) {
  const { t } = useTranslation()
  const lines = [
    ...new Map(
      wm.entries
        .filter((e) => e.orderLineId)
        .map((e) => [e.orderLineId!, { order: e.orderNumber ?? '', item: e.item ?? '' }]),
    ).entries(),
  ]
  const open = (orderLineId?: string, suffix?: string) =>
    void openWorkReport(
      wm.id!,
      `作業報告書_${wm.month}_${wm.employeeName}${suffix ? `_${suffix}` : ''}.pdf`,
      orderLineId,
    )
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <FileTextIcon />
          {t('worktime.report.button')}
          <ChevronDownIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {wm.status !== 'approved' && (
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            {t('worktime.report.unapproved')}
          </DropdownMenuLabel>
        )}
        {lines.map(([id, l]) => (
          <DropdownMenuItem key={id} onSelect={() => open(id, l.order)}>
            {t('worktime.report.customer', l)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => open()}>{t('worktime.report.internal')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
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

/** 一日 1 行：作業（あれば）と休暇（あれば）。以前のデータで作業が複数ある日は 2 行目以降も並べる */
interface EntryRow {
  key: string
  date: string
  work?: WorkEntry
  leave?: WorkEntry
}

/** 明細の一覧：その月の毎日を 1 行ずつ並べ、作業のない日は「—」。土日は日付を赤字にする */
export function Entries({ wm }: { wm: WorkMonth }) {
  const { t } = useTranslation()
  const { f, dateLabel, targetLabel, hoursText, categoryLabel, shiftTitle } = useWorktimeLabels()
  const holidays = new Set(wm.holidays.map((h) => h.date))
  const multiShift = wm.shifts.length > 1
  const holidayNames = new Map(wm.holidays.map((h) => [h.date, h.name]))
  /** 0 は空欄 */
  const hoursOrBlank = (h?: string) => (Number(h) ? hoursText(h!) : '')
  const rows = daysOf(wm.month).flatMap((date): EntryRow[] => {
    const entries = wm.entries.filter((e) => e.date === date)
    const leave = entries.find((e) => isLeave(e.category))
    const works = entries.filter((e) => !isLeave(e.category))
    if (!works.length) return [{ key: date, date, leave }]
    return works.map((work, i) => ({
      key: `${date}-${i}`,
      date,
      work,
      leave: i === 0 ? leave : undefined,
    }))
  })
  const columns: DataTableColumnDef<EntryRow>[] = [
    {
      id: 'date',
      header: f.date,
      meta: { mobile: 'title' },
      cell: ({ row }) => {
        const { date } = row.original
        return (
          <span className={isHoliday(date, holidays) ? 'text-destructive' : undefined}>
            {dateLabel(date)}
            {holidayNames.has(date) && (
              <span className="ml-1 text-xs">{holidayNames.get(date)}</span>
            )}
          </span>
        )
      },
    },
    {
      id: 'target',
      header: f.category,
      cell: ({ row }) => {
        const { work, leave } = row.original
        return work ? (
          targetLabel(work)
        ) : leave ? (
          ''
        ) : (
          <span className="text-muted-foreground">—</span>
        )
      },
    },
    {
      id: 'leave',
      header: f.leave,
      cell: ({ row }) => {
        const { leave } = row.original
        return leave ? categoryLabel(leave.category) : ''
      },
    },
    // シフトが複数のときだけ
    ...(multiShift
      ? [
          {
            id: 'shift',
            header: f.shift,
            cell: ({ row }) => {
              const { work } = row.original
              return work ? shiftTitle(wm.shifts[work.shift]?.name, work.shift) : ''
            },
          } satisfies DataTableColumnDef<EntryRow>,
        ]
      : []),
    {
      id: 'time',
      header: `${f.startTime}〜${f.endTime}`,
      cell: ({ row }) => {
        const { work } = row.original
        return work?.startTime && work.endTime
          ? `${hhmm(work.startTime)}〜${hhmm(work.endTime)}`
          : ''
      },
    },
    {
      id: 'breakMinutes',
      header: f.breakMinutes,
      meta: { align: 'right' },
      cell: ({ row }) => row.original.work?.breakMinutes ?? '',
    },
    {
      id: 'hours',
      header: f.hours,
      meta: { align: 'right' },
      cell: ({ row }) => {
        const { work } = row.original
        return work ? hoursText(work.hours) : ''
      },
    },
    {
      id: 'overtimeHours',
      header: f.overtimeHours,
      meta: { align: 'right' },
      cell: ({ row }) => hoursOrBlank(row.original.work?.overtimeHours),
    },
    {
      id: 'holidayHours',
      header: f.holidayHours,
      meta: { align: 'right' },
      cell: ({ row }) => hoursOrBlank(row.original.work?.holidayHours),
    },
    {
      id: 'note',
      header: f.note,
      cell: ({ row }) => row.original.work?.note ?? row.original.leave?.note ?? '',
    },
  ]
  return (
    <Card>
      <CardContent className="space-y-4">
        <DataTable
          columns={columns}
          data={rows}
          // 一ヶ月分（最大 31 日 + 同じ日の複数行）は 1 ページで見せる
          paginate={false}
          // 内部でスクロール（見出しは固定）、列の設定は出さない
          maxHeight="70vh"
          columnToggle={false}
          rowKey={(r) => r.key}
          emptyText={t('worktime.empty')}
        />
        {wm.files.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">{t('worktime.files')}</p>
            <FileList files={wm.files} />
          </div>
        )}
      </CardContent>
    </Card>
  )
}
