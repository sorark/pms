import { Link, useNavigate } from '@tanstack/react-router'
import {
  CheckCheckIcon,
  FileClockIcon,
  PencilIcon,
  StampIcon,
  Trash2Icon,
  Undo2Icon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatDateTime, useAccess } from '@sorark/raku/core'
import {
  ConfirmButton,
  Descriptions,
  EnumTag,
  ModalForm,
  PageContainer,
  type DescriptionItem,
} from '@sorark/raku/pro'
import { ChangeHistory, SYSTEM_PERMISSIONS, type ChangeLabels } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@sorark/raku/ui/tabs'
import { FileList } from '@/components/file-list'
import { expenseHooks, useExpenseActions } from '@/services/expenses'
import { expenseReturnSchema, type Expense, type ExpenseKind } from '@/types/expense'
import { ExpenseLines } from './expense-lines'
import { ExpenseNotFound } from './expense-not-found'
import { EXPENSE_PATHS } from './paths'
import { useExpenseLabels } from './use-expense-labels'

/**
 * 経費精算・旅費交通費精算の詳細（本人・参照権限のある人。他人の申請は后台が 403 → 見つからない表示）。
 * 申請・承認・経理の確認・差し戻し・支払の取消は種類によらず同じ
 */
export function ExpenseDetail({
  id,
  kind,
  tab = 'basic',
  onTabChange,
}: {
  id: string
  kind: ExpenseKind
  tab?: 'basic' | 'history'
  onTabChange: (tab: 'basic' | 'history') => void
}) {
  const navigate = useNavigate()
  const paths = EXPENSE_PATHS[kind]
  const { t } = useTranslation()
  const { data: expense, isPending } = expenseHooks.useDetail(id)
  const remove = expenseHooks.useRemove()
  const { submit, confirm, returnToApplicant, cancelPayment } = useExpenseActions()
  const can = useAccess()
  const canViewHistory = can(SYSTEM_PERMISSIONS.auditView)
  const activeTab = tab === 'history' && !canViewHistory ? 'basic' : tab

  if (!expense || expense.kind !== kind) {
    return isPending ? <Skeleton className="h-96" /> : <ExpenseNotFound kind={kind} />
  }
  const e = expense
  const approval = e.approval
  const basic = (
    <div className="space-y-4">
      {e.status === 'approved' && (
        <p className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
          {t('expense.hints.approvedWaiting')}
        </p>
      )}
      {e.status === 'returned' && (
        <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          {t('expense.hints.returnedToFix')}
        </p>
      )}
      <BasicInfo expense={e} />
      <Card>
        <CardContent>
          <ExpenseLines expense={e} />
        </CardContent>
      </Card>
    </div>
  )

  return (
    <PageContainer
      title={e.title}
      back={paths.list}
      description={`${e.number} · ${e.employeeCode} ${e.employeeName}`}
      extra={
        <>
          {e.editable && !approval && (
            <ConfirmButton
              variant="outline"
              danger
              title={t('expense.deleteConfirm', { name: e.title })}
              onConfirm={async () => {
                await remove.mutateAsync(e)
                await navigate({ to: paths.list })
              }}
            >
              <Trash2Icon className="text-destructive" />
              {t('common.delete')}
            </ConfirmButton>
          )}
          {e.editable && (
            <Button asChild variant="outline">
              <Link to={paths.edit} params={{ id }}>
                <PencilIcon />
                {t('common.edit')}
              </Link>
            </Button>
          )}
          {approval && (
            <Button asChild variant={approval.status === 'returned' ? 'default' : 'outline'}>
              <Link to="/approvals/$id" params={{ id: approval.id }}>
                <FileClockIcon />
                {t(`expense.states.${approval.status}`)}
              </Link>
            </Button>
          )}
          {e.editable && !approval && (
            <ConfirmButton
              title={t('expense.submitConfirm', { name: e.title })}
              onConfirm={() => submit.mutateAsync(e)}
            >
              <StampIcon />
              {t('expense.submit')}
            </ConfirmButton>
          )}
          {e.confirmable && (
            <>
              <ModalForm
                title={t('expense.returnTitle', { name: e.title })}
                description={t('expense.returnDescription')}
                trigger={
                  <Button variant="outline">
                    <Undo2Icon />
                    {t('expense.return')}
                  </Button>
                }
                schema={expenseReturnSchema}
                fields={[{ name: 'reason', label: t('approval.reason'), type: 'textarea' }]}
                defaultValues={{ version: e.version, reason: '' }}
                submitText={t('expense.return')}
                onSubmit={(data) => returnToApplicant.mutateAsync({ id: e.id, data })}
              />
              <ConfirmButton
                title={t('expense.confirmConfirm', { name: e.title })}
                onConfirm={() => confirm.mutateAsync(e)}
              >
                <CheckCheckIcon />
                {t('expense.confirm')}
              </ConfirmButton>
            </>
          )}
          {e.status === 'paid' && can('expense:pay') && (
            <ConfirmButton
              variant="outline"
              title={t('expense.cancelPaymentConfirm', { name: e.title })}
              onConfirm={() => cancelPayment.mutateAsync(e)}
            >
              <Undo2Icon />
              {t('expense.cancelPayment')}
            </ConfirmButton>
          )}
        </>
      }
    >
      {canViewHistory ? (
        <Tabs value={activeTab} onValueChange={(v) => onTabChange(v as 'basic' | 'history')}>
          <TabsList>
            <TabsTrigger value="basic">{t('expense.sections.basic')}</TabsTrigger>
            <TabsTrigger value="history">{t('system.audit.history')}</TabsTrigger>
          </TabsList>
          <TabsContent value="basic">{basic}</TabsContent>
          <TabsContent value="history">
            <History expense={e} />
          </TabsContent>
        </Tabs>
      ) : (
        basic
      )}
    </PageContainer>
  )
}

function BasicInfo({ expense: e }: { expense: Expense }) {
  const { t } = useTranslation()
  const { f, stateMap, periodText } = useExpenseLabels()
  const by = (at?: string | null, name?: string | null) =>
    at ? `${formatDateTime(at)}${name ? `（${name}）` : ''}` : '-'
  const items: DescriptionItem[] = [
    { label: f.number, value: e.number },
    { label: f.status, value: <EnumTag value={e.status} map={stateMap} /> },
    { label: f.employee, value: `${e.employeeCode} ${e.employeeName}` },
    { label: f.dept, value: e.deptName ?? '-' },
    ...(e.month ? [{ label: t('travel.fields.month'), value: e.month }] : []),
    { label: f.period, value: periodText(e.firstDate, e.lastDate) },
    { label: f.approvedAt, value: by(e.approvedAt, e.approvedByName) },
    { label: f.confirmedAt, value: by(e.confirmedAt, e.confirmedByName) },
    {
      label: f.paidOn,
      value: e.paidOn ? `${e.paidOn}（${by(e.paidAt, e.paidByName)}）` : '-',
    },
    { label: f.files, value: <FileList files={e.files} />, span: 2 },
    { label: f.note, value: e.note ?? '-', span: 2 },
  ]
  return (
    <Card>
      <CardContent>
        <Descriptions items={items} columns={2} />
      </CardContent>
    </Card>
  )
}

function History({ expense }: { expense: Expense }) {
  const { f, lf, tl, categoryMap, typeMap, modeMap } = useExpenseLabels()
  const labels: ChangeLabels = {
    fields: {
      ...f,
      ...lf,
      ...tl,
      orderId: lf.order,
      projectId: lf.project,
      totalAmount: f.totalAmount,
      fileIds: f.files,
      travelLines: f.lines,
    },
    value: (field, value) => {
      if (typeof value !== 'string') return undefined
      const v = value.toLowerCase()
      const map =
        field === 'category'
          ? categoryMap
          : field === 'type'
            ? typeMap
            : field === 'transport'
              ? modeMap
              : undefined
      return (map as Record<string, { label: unknown }> | undefined)?.[v]?.label as
        string | undefined
    },
  }
  return (
    <Card>
      <CardContent>
        <ChangeHistory entityType="expense" entityId={expense.id} labels={labels} />
      </CardContent>
    </Card>
  )
}
