import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { toPurchaseFormValues } from '@/components/purchase/form-values'
import { PurchaseForm } from '@/components/purchase/purchase-form'
import { PurchaseNotFound } from '@/components/purchase/purchase-not-found'
import { purchaseHooks } from '@/services/purchase-orders'

export const Route = createFileRoute('/_layout/purchase-orders/$id/edit')({
  beforeLoad: requirePermission('purchase:edit'),
  component: PurchaseEditPage,
})

function PurchaseEditPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data: purchase, isPending } = purchaseHooks.useDetail(id)
  const update = purchaseHooks.useUpdate()
  const toDetail = () => navigate({ to: '/purchase-orders/$id', params: { id } })

  if (!purchase) {
    return isPending ? <Skeleton className="h-96 max-w-6xl" /> : <PurchaseNotFound />
  }
  return (
    <PageContainer
      title={t('purchase.edit', { name: purchase.title })}
      description={purchase.number}
      back={`/purchase-orders/${purchase.id}`}
    >
      <PurchaseForm
        defaultValues={toPurchaseFormValues(purchase)}
        currentStatus={purchase.status}
        onSubmit={async (values) => {
          await update.mutateAsync({ id, data: values })
          await toDetail()
        }}
        onCancel={toDetail}
      />
    </PageContainer>
  )
}
