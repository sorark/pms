import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { PageContainer } from '@sorark/raku/pro'
import { TravelForm } from '@/components/expense/travel-form'
import { emptyTravelFormValues } from '@/components/expense/travel-form-values'
import { travelExpenseHooks } from '@/services/expenses'

/** 本人の新規申請（正社員・契約社員、1 か月 1 件。それ以外は后台がエラーを返す） */
export const Route = createFileRoute('/_layout/travel-expenses/new')({
  component: TravelExpenseCreatePage,
})

function TravelExpenseCreatePage() {
  const { t } = useTranslation()
  const navigate = Route.useNavigate()
  const create = travelExpenseHooks.useCreate()
  return (
    <PageContainer
      title={t('travel.create')}
      description={t('expense.hints.number')}
      back="/travel-expenses"
    >
      <TravelForm
        editing={false}
        defaultValues={emptyTravelFormValues()}
        onSubmit={async (values) => {
          const created = await create.mutateAsync(values)
          await navigate({ to: '/travel-expenses/$id', params: { id: created.id }, replace: true })
        }}
        onCancel={() => navigate({ to: '/travel-expenses' })}
      />
    </PageContainer>
  )
}
