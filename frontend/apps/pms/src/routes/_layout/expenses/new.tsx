import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { PageContainer } from '@sorark/raku/pro'
import { ExpenseForm } from '@/components/expense/expense-form'
import { emptyExpenseFormValues } from '@/components/expense/form-values'
import { expenseHooks } from '@/services/expenses'

/** 本人の新規申請（正社員・契約社員。それ以外は后台がエラーを返す） */
export const Route = createFileRoute('/_layout/expenses/new')({
  component: ExpenseCreatePage,
})

function ExpenseCreatePage() {
  const { t } = useTranslation()
  const navigate = Route.useNavigate()
  const create = expenseHooks.useCreate()
  return (
    <PageContainer
      title={t('expense.create')}
      description={t('expense.hints.number')}
      back="/expenses"
    >
      <ExpenseForm
        defaultValues={emptyExpenseFormValues()}
        onSubmit={async (values) => {
          const created = await create.mutateAsync(values)
          await navigate({ to: '/expenses/$id', params: { id: created.id }, replace: true })
        }}
        onCancel={() => navigate({ to: '/expenses' })}
      />
    </PageContainer>
  )
}
