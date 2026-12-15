import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { ExpenseNotFound } from '@/components/expense/expense-not-found'
import { TravelForm } from '@/components/expense/travel-form'
import { toTravelFormValues } from '@/components/expense/travel-form-values'
import { travelExpenseHooks } from '@/services/expenses'

/** 本人が修正（未申請・差し戻しのとき。変更できるかは后台が判断、対象月は変えられない） */
export const Route = createFileRoute('/_layout/travel-expenses/$id/edit')({
  component: TravelExpenseEditPage,
})

function TravelExpenseEditPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data: expense, isPending } = travelExpenseHooks.useDetail(id)
  const update = travelExpenseHooks.useUpdate()
  const toDetail = () => navigate({ to: '/travel-expenses/$id', params: { id } })

  if (!expense || expense.kind !== 'travel') {
    return isPending ? <Skeleton className="h-96 max-w-7xl" /> : <ExpenseNotFound kind="travel" />
  }
  return (
    <PageContainer
      title={t('travel.edit', { name: expense.title })}
      description={expense.number}
      back={`/travel-expenses/${expense.id}`}
    >
      <TravelForm
        editing
        defaultValues={toTravelFormValues(expense)}
        onSubmit={async (values) => {
          await update.mutateAsync({ id, data: values })
          await toDetail()
        }}
        onCancel={toDetail}
      />
    </PageContainer>
  )
}
