import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { toFormValues } from '@/components/order/form-values'
import { OrderForm } from '@/components/order/order-form'
import { OrderNotFound } from '@/components/order/order-not-found'
import { orderHooks } from '@/services/orders'

export const Route = createFileRoute('/_layout/orders/$id/edit')({
  beforeLoad: requirePermission('order:edit'),
  component: OrderEditPage,
})

function OrderEditPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data: order, isPending } = orderHooks.useDetail(id)
  const update = orderHooks.useUpdate()
  const toDetail = () => navigate({ to: '/orders/$id', params: { id } })

  if (!order) {
    return isPending ? <Skeleton className="h-96 max-w-6xl" /> : <OrderNotFound />
  }
  return (
    <PageContainer
      title={t('order.edit', { name: order.title })}
      description={order.number}
      back={`/orders/${order.id}`}
    >
      {/* 已被他人修改（409）时框架刷新数据，表单随之重置为最新内容 */}
      <OrderForm
        defaultValues={toFormValues(order)}
        currentStatus={order.status}
        onSubmit={async (values) => {
          await update.mutateAsync({ id, data: values })
          await toDetail()
        }}
        onCancel={toDetail}
      />
    </PageContainer>
  )
}
