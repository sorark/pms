import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { ExpenseForm } from '@/components/expense/expense-form'
import { ExpenseNotFound } from '@/components/expense/expense-not-found'
import { toExpenseFormValues } from '@/components/expense/form-values'
import { expenseHooks } from '@/services/expenses'

/** 本人が修正（未申請・差し戻しのとき。変更できるかは后台が判断） */
export const Route = createFileRoute('/_layout/expenses/$id/edit')({
  component: ExpenseEditPage,
})

function ExpenseEditPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data: expense, isPending } = expenseHooks.useDetail(id)
  const update = expenseHooks.useUpdate()
  const toDetail = () => navigate({ to: '/expenses/$id', params: { id } })

  if (!expense) {
    return isPending ? <Skeleton className="h-96 max-w-6xl" /> : <ExpenseNotFound />
  }
  return (
    <PageContainer
      title={t('expense.edit', { name: expense.title })}
      description={expense.number}
      back={`/expenses/${expense.id}`}
    >
      <ExpenseForm
        defaultValues={toExpenseFormValues(expense)}
        onSubmit={async (values) => {
          await update.mutateAsync({ id, data: values })
          await toDetail()
        }}
        onCancel={toDetail}
      />
    </PageContainer>
  )
}
