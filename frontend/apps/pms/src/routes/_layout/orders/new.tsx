import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { emptyFormValues, renewalFormValues } from '@/components/order/form-values'
import { OrderForm } from '@/components/order/order-form'
import { OrderNotFound } from '@/components/order/order-not-found'
import { orderHooks } from '@/services/orders'

/**
 * 取引先・プロジェクト詳細の「受注を登録」から開いたときは顧客・プロジェクトを指定済みにする。
 * 受注詳細の「契約更新」（renewFrom）は前の受注をコピーして次の期間にする
 */
const searchSchema = z.object({
  partnerId: z.string().optional().catch(undefined),
  projectId: z.string().optional().catch(undefined),
  renewFrom: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/orders/new')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('order:edit'),
  component: OrderCreatePage,
})

function OrderCreatePage() {
  const { t } = useTranslation()
  const { partnerId, projectId, renewFrom } = Route.useSearch()
  const navigate = Route.useNavigate()
  const create = orderHooks.useCreate()
  const { data: previous, isPending } = orderHooks.useDetail(renewFrom)
  if (renewFrom && !previous) {
    return isPending ? <Skeleton className="h-96 max-w-6xl" /> : <OrderNotFound />
  }
  return (
    <PageContainer
      title={previous ? t('order.renewal.title', { name: previous.title }) : t('order.create')}
      description={
        previous
          ? t('order.renewal.description', { number: previous.number })
          : t('order.hints.number')
      }
      back={previous ? `/orders/${previous.id}` : '/orders'}
    >
      <OrderForm
        defaultValues={
          previous ? renewalFormValues(previous) : emptyFormValues({ partnerId, projectId })
        }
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
