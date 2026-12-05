import { format } from 'date-fns'
import {
  CheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CornerUpLeftIcon,
  SendIcon,
  Undo2Icon,
  XIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { StatusTag } from '../pro/status-tag'
import type { TagColor } from '../pro/status-map'
import { cn } from '../lib/utils'
import type {
  ApprovalActionRecord,
  ApprovalActionType,
  ApprovalDetail,
  ApprovalRequest,
  ApprovalStatus,
  ApprovalStep,
  ApprovalStepStatus,
} from './types'

const time = (v?: string | null) => (v ? format(new Date(v), 'yyyy-MM-dd HH:mm') : '-')

const STATUS_COLOR: Record<ApprovalStatus, TagColor> = {
  pending: 'primary',
  returned: 'warning',
  approved: 'success',
  rejected: 'error',
  withdrawn: 'default',
}

/** 申请的状态（承认中时显示轮到的步骤名） */
export function ApprovalStatusTag({
  request,
  showStep = true,
}: {
  request: Pick<ApprovalRequest, 'status' | 'stepName'>
  showStep?: boolean
}) {
  const { t } = useTranslation()
  return (
    <StatusTag color={STATUS_COLOR[request.status]}>
      {t(`approval.status.${request.status}`)}
      {showStep && request.status === 'pending' && request.stepName
        ? `（${request.stepName}）`
        : ''}
    </StatusTag>
  )
}

const STEP_ICON: Record<ApprovalStepStatus, typeof CheckIcon> = {
  waiting: CircleDashedIcon,
  pending: CircleDotIcon,
  approved: CheckIcon,
  returned: CornerUpLeftIcon,
  rejected: XIcon,
  cancelled: CircleDashedIcon,
}

const STEP_CLASS: Record<ApprovalStepStatus, string> = {
  waiting: 'border-border text-muted-foreground',
  pending: 'border-primary bg-primary/10 text-primary',
  approved: 'border-success bg-success/10 text-success',
  returned: 'border-warning bg-warning/15 text-warning',
  rejected: 'border-destructive bg-destructive/10 text-destructive',
  cancelled: 'border-border text-muted-foreground/60',
}

/** 承认路线：各步骤的状态、承认人、处理人与评论 */
export function ApprovalSteps({ steps }: { steps: ApprovalStep[] }) {
  const { t } = useTranslation()
  return (
    <ol className="space-y-0" aria-label={t('approval.detail.route')}>
      {steps.map((s, i) => {
        const Icon = STEP_ICON[s.status]
        return (
          <li key={s.stepNo} className="relative flex gap-3 pb-5 last:pb-0" data-status={s.status}>
            {i < steps.length - 1 && (
              <span className="absolute top-7 bottom-1 left-3.5 w-px bg-border" aria-hidden />
            )}
            <span
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-full border [&_svg]:size-3.5',
                STEP_CLASS[s.status],
              )}
            >
              <Icon />
            </span>
            <div className="min-w-0 flex-1 space-y-1 pt-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-medium">
                  {t('approval.detail.stepNo', { no: s.stepNo })} {s.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {t(`approval.stepStatus.${s.status}`)}
                </span>
              </div>
              {s.approverNames.length > 0 && !s.actedByName && (
                <div className="text-xs text-muted-foreground">
                  {t('approval.detail.approvers')}: {s.approverNames.join('、')}
                </div>
              )}
              {s.actedByName && (
                <div className="text-xs text-muted-foreground">
                  {s.actedByName} · {time(s.actedAt)}
                </div>
              )}
              {s.comment && (
                <p className="rounded-md bg-muted px-3 py-2 text-sm whitespace-pre-wrap">
                  {s.comment}
                </p>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

const ACTION_ICON: Record<ApprovalActionType, typeof CheckIcon> = {
  submit: SendIcon,
  resubmit: SendIcon,
  approve: CheckIcon,
  return: CornerUpLeftIcon,
  reject: XIcon,
  withdraw: Undo2Icon,
}

/** 操作记录（全部回）。差し戻し后再申请时按回分组 */
export function ApprovalTimeline({ actions }: { actions: ApprovalActionRecord[] }) {
  const { t } = useTranslation()
  const multiRound = actions.some((a) => a.round > 1)
  return (
    <ol className="space-y-3" aria-label={t('approval.detail.history')}>
      {actions.map((a, i) => {
        const Icon = ACTION_ICON[a.action]
        const newRound = multiRound && (i === 0 || actions[i - 1].round !== a.round)
        return (
          <li key={i} className="space-y-3">
            {newRound && (
              <div className="text-xs font-medium text-muted-foreground">
                {t('approval.detail.round', { round: a.round })}
              </div>
            )}
            <div className="flex gap-3">
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="font-medium">{a.actorName ?? '-'}</span>
                  <span>
                    {t(`approval.action.${a.action}`)}
                    {a.stepName ? `（${a.stepName}）` : ''}
                  </span>
                  <span className="text-xs text-muted-foreground">{time(a.actedAt)}</span>
                </div>
                {a.comment && (
                  <p className="text-sm whitespace-pre-wrap text-muted-foreground">{a.comment}</p>
                )}
              </div>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** 没有定义 Detail 时的申请内容显示：按字段列出 */
export function ApprovalPayload({ detail }: { detail: ApprovalDetail }) {
  const entries = Object.entries(detail.payload)
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {entries.map(([k, v]) => (
        <div key={k} className="space-y-1">
          <dt className="text-sm text-muted-foreground">{k}</dt>
          <dd className="text-sm break-words">
            {v === null || v === undefined || v === ''
              ? '-'
              : typeof v === 'object'
                ? JSON.stringify(v)
                : String(v)}
          </dd>
        </div>
      ))}
    </dl>
  )
}
