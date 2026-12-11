import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { emptyFormValues } from '@/components/supplier-payment/form-values'
import { SupplierPaymentForm } from '@/components/supplier-payment/supplier-payment-form'
import { supplierPaymentHooks, useRefreshBills } from '@/services/supplier-payments'

/** 仕入詳細から開いたときは仕入先を指定済みにする */
const searchSchema = z.object({
  partnerId: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/supplier-payments/new')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('payable:edit'),
  component: SupplierPaymentCreatePage,
})

function SupplierPaymentCreatePage() {
  const { t } = useTranslation()
  const { partnerId } = Route.useSearch()
  const navigate = Route.useNavigate()
  const create = supplierPaymentHooks.useCreate()
  const refresh = useRefreshBills()
  return (
    <PageContainer
      title={t('supplierPayment.create')}
      description={t('supplierPayment.description')}
      back="/supplier-payments"
    >
      <SupplierPaymentForm
        defaultValues={emptyFormValues(partnerId)}
        onSubmit={async (values) => {
          await create.mutateAsync(values)
          await refresh()
          await navigate({ to: '/supplier-payments', replace: true })
        }}
        onCancel={() => navigate({ to: '/supplier-payments' })}
      />
    </PageContainer>
  )
}
