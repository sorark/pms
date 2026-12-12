import { createFileRoute, Link } from '@tanstack/react-router'
import {
  CheckCheckIcon,
  FileClockIcon,
  PencilIcon,
  StampIcon,
  Trash2Icon,
  Undo2Icon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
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
import { ExpenseLines } from '@/components/expense/expense-lines'
import { ExpenseNotFound } from '@/components/expense/expense-not-found'
import { useExpenseLabels } from '@/components/expense/use-expense-labels'
import { FileList } from '@/components/file-list'
import { expenseHooks, useExpenseActions } from '@/services/expenses'
import { expenseReturnSchema, type Expense } from '@/types/expense'

const TABS = ['basic', 'history'] as const

const searchSchema = z.object({
  tab: z.enum(TABS).optional().catch(undefined),
})

/** 本人・参照権限のある人が見られる（他人の申請は后台が 403 → 見つからない表示） */
export const Route = createFileRoute('/_layout/expenses/$id/')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  component: ExpenseDetailPage,
})

function ExpenseDetailPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const { tab = 'basic' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: expense, isPending } = expenseHooks.useDetail(id)
  const remove = expenseHooks.useRemove()
  const { submit, confirm, returnToApplicant, cancelPayment } = useExpenseActions()
  const can = useAccess()
  const canViewHistory = can(SYSTEM_PERMISSIONS.auditView)
  const activeTab = tab === 'history' && !canViewHistory ? 'basic' : tab

  if (!expense) {
    return isPending ? <Skeleton className="h-96" /> : <ExpenseNotFound />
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
      back="/expenses"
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
                await navigate({ to: '/expenses' })
              }}
            >
              <Trash2Icon className="text-destructive" />
              {t('common.delete')}
            </ConfirmButton>
          )}
          {e.editable && (
            <Button asChild variant="outline">
              <Link to="/expenses/$id/edit" params={{ id }}>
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
        <Tabs
          value={activeTab}
          onValueChange={(v) =>
            navigate({
              search: { tab: v === 'basic' ? undefined : (v as 'history') },
              replace: true,
            })
          }
        >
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
  const { f, stateMap, periodText } = useExpenseLabels()
  const by = (at?: string | null, name?: string | null) =>
    at ? `${formatDateTime(at)}${name ? `（${name}）` : ''}` : '-'
  const items: DescriptionItem[] = [
    { label: f.number, value: e.number },
    { label: f.status, value: <EnumTag value={e.status} map={stateMap} /> },
    { label: f.employee, value: `${e.employeeCode} ${e.employeeName}` },
    { label: f.dept, value: e.deptName ?? '-' },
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
  const { f, lf, categoryMap } = useExpenseLabels()
  const labels: ChangeLabels = {
    fields: { ...f, ...lf, orderId: lf.order, totalAmount: f.totalAmount, fileIds: f.files },
    value: (field, value) => {
      if (field === 'category' && typeof value === 'string')
        return categoryMap[value.toLowerCase() as keyof typeof categoryMap]?.label as
          string | undefined
      return undefined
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
