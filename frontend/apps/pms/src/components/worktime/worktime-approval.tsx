import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ExternalLinkIcon, PencilIcon } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { useAccess } from '@sorark/raku/core'
import { Descriptions, ModalForm, type DescriptionItem } from '@sorark/raku/pro'
import type { ApprovalDetail } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { useWorkMonthActions, useWorkMonthDetail } from '@/services/worktime'
import type { WorkMonth, WorkMonthPayload } from '@/types/worktime'
import { useWorktimeLabels } from './use-worktime-labels'
import { Entries } from './work-month-view'

const payloadOf = (detail: ApprovalDetail) => detail.payload as unknown as WorkMonthPayload
const active = (detail: ApprovalDetail) =>
  detail.request.status === 'pending' || detail.request.status === 'returned'

/** 作業表を開くリンク：他人の作業表を見られる人は社員別の画面、本人は自分の作業時間 */
function OpenLink({ wm, children }: { wm: WorkMonth; children: React.ReactNode }) {
  const can = useAccess()
  return (
    <Button asChild variant="outline" size="sm">
      {can('worktime:view') || can('worktime:edit') ? (
        <Link
          to="/worktimes/$employeeId"
          params={{ employeeId: wm.employeeId }}
          search={{ month: wm.month }}
        >
          {children}
        </Link>
      ) : (
        <Link to="/worktime" search={{ month: wm.month }}>
          {children}
        </Link>
      )}
    </Button>
  )
}

/** 承認画面：提出された作業表（現在の内容。提出後に変わっていれば注意を表示） */
export function WorkMonthApprovalDetail({ detail }: { detail: ApprovalDetail }) {
  const { t } = useTranslation()
  const { f, trimDecimal } = useWorktimeLabels()
  const p = payloadOf(detail)
  const { data: wm, isPending } = useWorkMonthDetail(p.workMonthId)
  // 承認・差し戻し・取下げで作業表の状態が変わるので読み直す
  const qc = useQueryClient()
  const status = detail.request.status
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: ['work-months'] })
  }, [qc, status])
  if (isPending) return <Skeleton className="h-40" />
  if (!wm) return null
  const items: DescriptionItem[] = [
    { label: f.employee, value: `${wm.employeeCode} ${wm.employeeName}` },
    { label: f.month, value: wm.month },
    { label: f.totalHours, value: t('worktime.hours', { hours: trimDecimal(wm.totalHours) }) },
    { label: f.days, value: wm.days },
  ]
  return (
    <div className="space-y-4" data-testid="worktime-approval-detail">
      {active(detail) && wm.version !== p.version && (
        <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          {t('worktime.approval.changed')}
        </p>
      )}
      <Descriptions items={items} columns={2} />
      <Entries wm={wm} />
      <OpenLink wm={wm}>
        <ExternalLinkIcon />
        {t('worktime.approval.open')}
      </OpenLink>
    </div>
  )
}

/** 差し戻し後の再提出：作業時間の画面で修正してから、修正後の内容で提出し直す */
export function WorkMonthApprovalResubmit({
  detail,
  open,
  onOpenChange,
  onDone,
}: {
  detail: ApprovalDetail
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { resubmit } = useWorkMonthActions()
  const { data: wm } = useWorkMonthDetail(payloadOf(detail).workMonthId)
  return (
    <ModalForm
      open={open}
      onOpenChange={onOpenChange}
      title={t('approval.op.resubmit')}
      description={
        <span className="space-y-3">
          <span className="block">{detail.request.summary}</span>
          <span className="block">{t('worktime.approval.resubmitDescription')}</span>
          {wm && (
            <OpenLink wm={wm}>
              <PencilIcon />
              {t('worktime.approval.edit')}
            </OpenLink>
          )}
        </span>
      }
      schema={z.object({})}
      fields={[]}
      defaultValues={{}}
      submitText={t('approval.op.resubmit')}
      onSubmit={async () => {
        await resubmit.mutateAsync({
          approvalId: detail.request.id,
          version: detail.request.version,
        })
        onDone()
      }}
    />
  )
}
