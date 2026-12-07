import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { emptyFormValues } from '@/components/payment/form-values'
import { PaymentForm } from '@/components/payment/payment-form'
import { paymentHooks, useRefreshInvoices } from '@/services/payments'

/** 請求書詳細から開いたときは顧客を指定済みにする */
const searchSchema = z.object({
  partnerId: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/payments/new')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('payment:edit'),
  component: PaymentCreatePage,
})

function PaymentCreatePage() {
  const { t } = useTranslation()
  const { partnerId } = Route.useSearch()
  const navigate = Route.useNavigate()
  const create = paymentHooks.useCreate()
  const refreshInvoices = useRefreshInvoices()
  return (
    <PageContainer
      title={t('payment.create')}
      description={t('payment.description')}
      back="/payments"
    >
      <PaymentForm
        defaultValues={emptyFormValues(partnerId)}
        onSubmit={async (values) => {
          await create.mutateAsync(values)
          await refreshInvoices()
          await navigate({ to: '/payments', replace: true })
        }}
        onCancel={() => navigate({ to: '/payments' })}
      />
    </PageContainer>
  )
}
