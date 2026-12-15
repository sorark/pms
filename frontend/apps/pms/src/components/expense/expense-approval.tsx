import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ExternalLinkIcon, PencilIcon } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Descriptions, ModalForm, type DescriptionItem } from '@sorark/raku/pro'
import type { ApprovalDetail } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { FileList } from '@/components/file-list'
import { expenseHooks, useExpenseActions } from '@/services/expenses'
import type { ExpensePayload } from '@/types/expense'
import { ExpenseLines } from './expense-lines'
import { EXPENSE_PATHS } from './paths'
import { useExpenseLabels } from './use-expense-labels'

const payloadOf = (detail: ApprovalDetail) => detail.payload as unknown as ExpensePayload
const active = (detail: ApprovalDetail) =>
  detail.request.status === 'pending' || detail.request.status === 'returned'

/** 承認画面：申請された経費精算（現在の内容。申請後に変わっていれば注意を表示） */
export function ExpenseApprovalDetail({ detail }: { detail: ApprovalDetail }) {
  const { t } = useTranslation()
  const { f, periodText } = useExpenseLabels()
  const p = payloadOf(detail)
  const { data: expense, isPending } = expenseHooks.useDetail(p.claimId)
  // 承認・差し戻し・取下げで経費精算の状態が変わるので読み直す
  const qc = useQueryClient()
  const status = detail.request.status
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: expenseHooks.keys.all })
  }, [qc, status])
  if (isPending) return <Skeleton className="h-40" />
  if (!expense) return null
  const items: DescriptionItem[] = [
    { label: f.number, value: expense.number },
    { label: f.employee, value: `${expense.employeeCode} ${expense.employeeName}` },
    { label: f.kind, value: t(`travel.kinds.${expense.kind}`) },
    { label: f.title, value: expense.title },
    { label: f.period, value: periodText(expense.firstDate, expense.lastDate) },
    { label: f.files, value: <FileList files={expense.files} />, span: 2 },
    { label: f.note, value: expense.note ?? '-', span: 2 },
  ]
  return (
    <div className="space-y-4" data-testid="expense-approval-detail">
      {active(detail) && expense.version !== p.version && (
        <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          {t('expense.approval.changed')}
        </p>
      )}
      <Descriptions items={items} columns={2} />
      <ExpenseLines expense={expense} />
      <Button asChild variant="outline" size="sm">
        <Link to={EXPENSE_PATHS[expense.kind].detail} params={{ id: expense.id }}>
          <ExternalLinkIcon />
          {t('expense.approval.open')}
        </Link>
      </Button>
    </div>
  )
}

/** 差し戻し後の再申請：経費精算の画面で修正してから、修正後の内容で申請し直す */
export function ExpenseApprovalResubmit({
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
  const { resubmit } = useExpenseActions()
  const claimId = payloadOf(detail).claimId
  const { data: expense } = expenseHooks.useDetail(claimId)
  return (
    <ModalForm
      open={open}
      onOpenChange={onOpenChange}
      title={t('approval.op.resubmit')}
      description={
        <span className="space-y-3">
          <span className="block">{detail.request.summary}</span>
          <span className="block">{t('expense.approval.resubmitDescription')}</span>
          <Button asChild variant="outline" size="sm">
            <Link to={EXPENSE_PATHS[expense?.kind ?? 'expense'].edit} params={{ id: claimId }}>
              <PencilIcon />
              {t('expense.approval.edit')}
            </Link>
          </Button>
        </span>
      }
      schema={z.object({})}
      fields={[]}
      defaultValues={{}}
      submitText={t('approval.op.resubmit')}
      onSubmit={async () => {
        await resubmit.mutateAsync({
          id: detail.request.id,
          version: detail.request.version,
        })
        onDone()
      }}
    />
  )
}
