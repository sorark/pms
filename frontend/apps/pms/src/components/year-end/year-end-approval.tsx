import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ExternalLinkIcon, PencilIcon } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { useAccess } from '@sorark/raku/core'
import { Descriptions, ModalForm } from '@sorark/raku/pro'
import type { ApprovalDetail } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { useYearEndActions, useYearEndDetail } from '@/services/year-end'
import type { YearEnd, YearEndPayload } from '@/types/year-end'
import { YearEndSummary } from './year-end-view'

const payloadOf = (detail: ApprovalDetail) => detail.payload as unknown as YearEndPayload
const active = (detail: ApprovalDetail) =>
  detail.request.status === 'pending' || detail.request.status === 'returned'

/** 申告を開くリンク：他人の申告を見られる人は社員別の画面、本人は自分の申告 */
function OpenLink({ data, children }: { data: YearEnd; children: React.ReactNode }) {
  const can = useAccess()
  return (
    <Button asChild variant="outline" size="sm">
      {can('payroll:view') ? (
        <Link
          to="/year-ends/$employeeId"
          params={{ employeeId: data.employeeId }}
          search={{ year: data.year }}
        >
          {children}
        </Link>
      ) : (
        <Link to="/year-end" search={{ year: data.year }}>
          {children}
        </Link>
      )}
    </Button>
  )
}

/** 承認画面：提出された申告（現在の内容。提出後に変わっていれば注意を表示） */
export function YearEndApprovalDetail({ detail }: { detail: ApprovalDetail }) {
  const { t } = useTranslation()
  const p = payloadOf(detail)
  const { data, isPending } = useYearEndDetail(p.declarationId)
  // 承認・差し戻し・取下げで申告の状態が変わるので読み直す
  const qc = useQueryClient()
  const status = detail.request.status
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: ['year-end'] })
  }, [qc, status])
  if (isPending) return <Skeleton className="h-40" />
  if (!data) return null
  return (
    <div className="space-y-4" data-testid="year-end-approval-detail">
      {active(detail) && data.version !== p.version && (
        <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          {t('yearEnd.approval.changed')}
        </p>
      )}
      <Descriptions
        items={[
          {
            label: t('yearEnd.fields.employee'),
            value: `${data.employeeCode} ${data.employeeName}`,
          },
          { label: t('yearEnd.fields.year'), value: t('yearEnd.yearLabel', { year: data.year }) },
        ]}
        columns={2}
      />
      <YearEndSummary data={data} />
      <OpenLink data={data}>
        <ExternalLinkIcon />
        {t('yearEnd.approval.open')}
      </OpenLink>
    </div>
  )
}

/** 差し戻し後の再提出：申告の画面で修正してから、修正後の内容で提出し直す */
export function YearEndApprovalResubmit({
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
  const { resubmit } = useYearEndActions()
  const { data } = useYearEndDetail(payloadOf(detail).declarationId)
  return (
    <ModalForm
      open={open}
      onOpenChange={onOpenChange}
      title={t('approval.op.resubmit')}
      description={
        <span className="space-y-3">
          <span className="block">{detail.request.summary}</span>
          <span className="block">{t('yearEnd.approval.resubmitDescription')}</span>
          {data && (
            <OpenLink data={data}>
              <PencilIcon />
              {t('yearEnd.approval.edit')}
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
