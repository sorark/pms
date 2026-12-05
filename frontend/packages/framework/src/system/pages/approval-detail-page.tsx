import { useParams } from '@tanstack/react-router'
import { format } from 'date-fns'
import { CheckIcon, CornerUpLeftIcon, PencilIcon, Undo2Icon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { zodMsg } from '../../i18n/translate'
import { ConfirmButton } from '../../pro/confirm-button'
import { Descriptions } from '../../pro/descriptions'
import { ModalForm } from '../../pro/modal-form'
import { PageContainer } from '../../pro/page-container'
import { Button } from '../../ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '../../ui/card'
import { Skeleton } from '../../ui/skeleton'
import {
  ApprovalPayload,
  ApprovalStatusTag,
  ApprovalSteps,
  ApprovalTimeline,
} from '../approval-components'
import {
  useApprovalDetail,
  useApprovalOperation,
  useInvalidateApprovals,
  type ApprovalOperation,
  type ApprovalTypes,
} from '../approvals'
import type { ApprovalDetail } from '../types'

const time = (v?: string | null) => (v ? format(new Date(v), 'yyyy-MM-dd HH:mm') : '-')

const optionalComment = z.object({
  comment: z
    .string()
    .trim()
    .max(1000, zodMsg('validation.maxLength', { count: 1000 })),
})
const requiredComment = z.object({
  comment: z
    .string()
    .trim()
    .min(1, zodMsg('approval.commentRequired'))
    .max(1000, zodMsg('validation.maxLength', { count: 1000 })),
})

/**
 * 申请详细（路由 /approvals/$id，登录即可使用）：申请内容、承认路线、操作记录，
 * 以及承认人的「承認 / 差し戻し / 却下」、申请人的「取下げ / 修改再申请」。
 * 业务系统的路由：component: () => <ApprovalDetailPage types={approvalTypes} />
 */
export function ApprovalDetailPage({
  types = {},
  back = '/approvals',
}: {
  types?: ApprovalTypes
  /** 「返回」按钮在直接打开（通知中的链接等）时跳转的路径 */
  back?: string
}) {
  const { t } = useTranslation()
  const { id } = useParams({ strict: false }) as { id: string }
  const { data, isPending, isError } = useApprovalDetail(id)

  if (isPending) {
    return (
      <PageContainer title={t('approval.detail.title')} back={back}>
        <Skeleton className="h-40 w-full" />
      </PageContainer>
    )
  }
  if (isError || !data) {
    return (
      <PageContainer title={t('approval.detail.title')} back={back}>
        <p className="py-12 text-center text-sm text-muted-foreground">{t('approval.notFound')}</p>
      </PageContainer>
    )
  }
  return <Detail detail={data} config={types[data.request.type] ?? {}} back={back} />
}

function Detail({
  detail,
  config,
  back,
}: {
  detail: ApprovalDetail
  config: ApprovalTypes[string]
  back: string
}) {
  const { t } = useTranslation()
  const r = detail.request
  const Content = config.Detail ?? ApprovalPayload
  const hasActions =
    detail.canApprove || detail.canWithdraw || (detail.canResubmit && !!config.Resubmit)

  return (
    <PageContainer
      title={`${r.typeName}：${r.summary}`}
      back={back}
      extra={<ApprovalStatusTag request={r} />}
      className={hasActions ? 'pb-24 md:pb-0' : undefined}
    >
      <Card>
        <CardHeader>
          <CardTitle>{t('approval.detail.content')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <Descriptions
            columns={3}
            items={[
              { label: t('approval.fields.applicant'), value: r.applicantName },
              { label: t('approval.fields.submittedAt'), value: time(r.submittedAt) },
              { label: t('approval.fields.status'), value: <ApprovalStatusTag request={r} /> },
            ]}
          />
          <Content detail={detail} />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              {t('approval.detail.route')}
              {r.round > 1 && (
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {t('approval.detail.round', { round: r.round })}
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ApprovalSteps steps={detail.steps} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t('approval.detail.history')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ApprovalTimeline actions={detail.actions} />
          </CardContent>
        </Card>
      </div>

      {hasActions && <ActionBar detail={detail} config={config} />}
    </PageContainer>
  )
}

/** 操作按钮：电脑上在内容下方，手机上固定在画面底部 */
function ActionBar({ detail, config }: { detail: ApprovalDetail; config: ApprovalTypes[string] }) {
  const { t } = useTranslation()
  const r = detail.request
  const operation = useApprovalOperation(r.id)
  const invalidate = useInvalidateApprovals()
  const [dialog, setDialog] = useState<Exclude<ApprovalOperation, 'withdraw'> | null>(null)
  const [resubmitting, setResubmitting] = useState(false)
  const Resubmit = config.Resubmit

  const run = (op: ApprovalOperation, comment?: string) =>
    operation.mutateAsync({ operation: op, version: r.version, comment })

  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap justify-end gap-2 border-t bg-background p-3 md:static md:border-0 md:bg-transparent md:p-0">
        {detail.canWithdraw && (
          <ConfirmButton
            variant="outline"
            title={t('approval.op.withdraw')}
            description={t('approval.withdrawConfirm')}
            confirmText={t('approval.op.withdraw')}
            danger
            onConfirm={() => run('withdraw')}
          >
            <Undo2Icon />
            {t('approval.op.withdraw')}
          </ConfirmButton>
        )}
        {detail.canResubmit && Resubmit && (
          <Button onClick={() => setResubmitting(true)}>
            <PencilIcon />
            {t('approval.op.resubmit')}
          </Button>
        )}
        {detail.canApprove && (
          <>
            <Button variant="outline" onClick={() => setDialog('reject')}>
              <XIcon />
              {t('approval.op.reject')}
            </Button>
            <Button variant="outline" onClick={() => setDialog('return')}>
              <CornerUpLeftIcon />
              {t('approval.op.return')}
            </Button>
            <Button onClick={() => setDialog('approve')}>
              <CheckIcon />
              {t('approval.op.approve')}
            </Button>
          </>
        )}
      </div>

      {dialog && (
        <ModalForm
          open
          onOpenChange={(o) => !o && setDialog(null)}
          title={t(`approval.op.${dialog}`)}
          description={t(`approval.opDescription.${dialog}`)}
          schema={dialog === 'approve' ? optionalComment : requiredComment}
          defaultValues={{ comment: '' }}
          fields={[
            {
              name: 'comment',
              label: t(dialog === 'approve' ? 'approval.comment' : 'approval.reason'),
              type: 'textarea',
            },
          ]}
          submitText={t(`approval.op.${dialog}`)}
          onSubmit={async (v) => {
            await run(dialog, v.comment)
            setDialog(null)
          }}
        />
      )}
      {Resubmit && (
        <Resubmit
          detail={detail}
          open={resubmitting}
          onOpenChange={setResubmitting}
          onDone={() => {
            setResubmitting(false)
            void invalidate()
          }}
        />
      )}
    </>
  )
}
