import { createFileRoute, Navigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { emptyFormValues } from '@/components/invoice/form-values'
import { InvoiceForm } from '@/components/invoice/invoice-form'
import { OrderNotFound } from '@/components/order/order-not-found'
import { invoiceHooks } from '@/services/invoices'
import { orderHooks } from '@/services/orders'
import { partnerHooks } from '@/services/partners'
import { partnerLabel } from '@/types/partner'

/** 受注詳細から開いたときは orderId、一覧の「新建」からは partnerId（顧客を選択済み） */
const searchSchema = z.object({
  orderId: z.string().optional().catch(undefined),
  partnerId: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/invoices/new')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('invoice:edit'),
  component: InvoiceCreatePage,
})

function InvoiceCreatePage() {
  const { t } = useTranslation()
  const { orderId = '', partnerId: partnerParam } = Route.useSearch()
  const navigate = Route.useNavigate()
  const create = invoiceHooks.useCreate()
  const { data: order, isPending: orderPending } = orderHooks.useDetail(orderId)
  const partnerId = order?.partnerId ?? partnerParam ?? ''
  const { data: partner } = partnerHooks.useDetail(partnerId)
  const toList = () => navigate({ to: '/invoices' })

  if (orderId && !order) {
    return orderPending ? <Skeleton className="h-96 max-w-6xl" /> : <OrderNotFound />
  }
  if (!partnerId) return <Navigate to="/invoices" replace />
  return (
    <PageContainer
      title={t('invoice.create')}
      description={[partner && partnerLabel(partner), order && `${order.number} ${order.title}`]
        .filter(Boolean)
        .join(' · ')}
      back="/invoices"
    >
      <InvoiceForm
        key={order?.id ?? partnerId}
        defaultValues={emptyFormValues(partnerId, order)}
        order={order}
        onSubmit={async (values) => {
          const created = await create.mutateAsync(values)
          await navigate({ to: '/invoices/$id', params: { id: created.id }, replace: true })
        }}
        onCancel={toList}
      />
    </PageContainer>
  )
}
