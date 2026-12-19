import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { emptyPurchaseFormValues, purchaseFromOrder } from '@/components/purchase/form-values'
import { PurchaseForm } from '@/components/purchase/purchase-form'
import { orderHooks } from '@/services/orders'
import { purchaseHooks } from '@/services/purchase-orders'

/** 受注詳細の「発注を作成」から開いたときは受注の内容を引き継ぐ、取引先詳細からは発注先、プロジェクト詳細からはプロジェクトを指定済み */
const searchSchema = z.object({
  partnerId: z.string().optional().catch(undefined),
  salesOrderId: z.string().optional().catch(undefined),
  /** プロジェクト詳細の「発注を作成」から（受注のない発注） */
  projectId: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/purchase-orders/new')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('purchase:edit'),
  component: PurchaseCreatePage,
})

function PurchaseCreatePage() {
  const { t } = useTranslation()
  const { partnerId, salesOrderId, projectId } = Route.useSearch()
  const navigate = Route.useNavigate()
  const create = purchaseHooks.useCreate()
  const { data: salesOrder, isPending } = orderHooks.useDetail(salesOrderId)
  const loading = !!salesOrderId && isPending

  return (
    <PageContainer
      title={t('purchase.create')}
      description={t('purchase.hints.number')}
      back="/purchase-orders"
    >
      {loading ? (
        <Skeleton className="h-96 max-w-6xl" />
      ) : (
        <PurchaseForm
          defaultValues={
            salesOrder
              ? purchaseFromOrder(salesOrder)
              : emptyPurchaseFormValues({ partnerId, projectId })
          }
          onSubmit={async (values) => {
            const created = await create.mutateAsync(values)
            await navigate({
              to: '/purchase-orders/$id',
              params: { id: created.id },
              replace: true,
            })
          }}
          onCancel={() => navigate({ to: '/purchase-orders' })}
        />
      )}
    </PageContainer>
  )
}
