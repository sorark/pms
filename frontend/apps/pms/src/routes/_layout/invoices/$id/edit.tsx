import { createFileRoute, Navigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { toFormValues } from '@/components/invoice/form-values'
import { InvoiceForm } from '@/components/invoice/invoice-form'
import { InvoiceNotFound } from '@/components/invoice/invoice-not-found'
import { invoiceHooks } from '@/services/invoices'
import { orderHooks } from '@/services/orders'
import { partnerLabel } from '@/types/partner'

export const Route = createFileRoute('/_layout/invoices/$id/edit')({
  beforeLoad: requirePermission('invoice:edit'),
  component: InvoiceEditPage,
})

function InvoiceEditPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data: invoice, isPending } = invoiceHooks.useDetail(id)
  const { data: order, isPending: orderPending } = orderHooks.useDetail(
    invoice?.orderId ?? undefined,
  )
  const update = invoiceHooks.useUpdate()
  const toDetail = () => navigate({ to: '/invoices/$id', params: { id } })

  if (!invoice) {
    return isPending ? <Skeleton className="h-96 max-w-6xl" /> : <InvoiceNotFound />
  }
  // 確定・取消後は変更できない
  if (invoice.status !== 'draft') return <Navigate to="/invoices/$id" params={{ id }} replace />
  if (invoice.orderId && orderPending) return <Skeleton className="h-96 max-w-6xl" />
  return (
    <PageContainer
      title={t('invoice.edit')}
      description={[
        invoice.partner && partnerLabel(invoice.partner),
        invoice.order && `${invoice.order.number} ${invoice.order.title}`,
      ]
        .filter(Boolean)
        .join(' · ')}
      back={`/invoices/${invoice.id}`}
    >
      {/* 已被他人修改（409）时框架刷新数据，表单随之重置为最新内容 */}
      <InvoiceForm
        defaultValues={toFormValues(invoice)}
        order={order}
        onSubmit={async (values) => {
          await update.mutateAsync({ id, data: values })
          await toDetail()
        }}
        onCancel={toDetail}
      />
    </PageContainer>
  )
}
