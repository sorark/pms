import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { emptyFormValues } from '@/components/order/form-values'
import { OrderForm } from '@/components/order/order-form'
import { orderHooks } from '@/services/orders'

/** 取引先・プロジェクト詳細の「受注を登録」から開いたときは顧客・プロジェクトを指定済みにする */
const searchSchema = z.object({
  partnerId: z.string().optional().catch(undefined),
  projectId: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/orders/new')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('order:edit'),
  component: OrderCreatePage,
})

function OrderCreatePage() {
  const { t } = useTranslation()
  const { partnerId, projectId } = Route.useSearch()
  const navigate = Route.useNavigate()
  const create = orderHooks.useCreate()
  return (
    <PageContainer title={t('order.create')} description={t('order.hints.number')} back="/orders">
      <OrderForm
        defaultValues={emptyFormValues({ partnerId, projectId })}
        onSubmit={async (values) => {
          const created = await create.mutateAsync(values)
          // 替换历史：浏览器返回时不再回到空白的新建画面
          await navigate({ to: '/orders/$id', params: { id: created.id }, replace: true })
        }}
        onCancel={() => navigate({ to: '/orders' })}
      />
    </PageContainer>
  )
}
