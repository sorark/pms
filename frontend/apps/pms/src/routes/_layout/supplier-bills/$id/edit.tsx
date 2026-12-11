import { createFileRoute, Navigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { toFormValues } from '@/components/supplier-bill/form-values'
import { SupplierBillForm } from '@/components/supplier-bill/supplier-bill-form'
import { SupplierBillNotFound } from '@/components/supplier-bill/supplier-bill-not-found'
import { purchaseHooks } from '@/services/purchase-orders'
import { supplierBillHooks } from '@/services/supplier-bills'
import { partnerLabel } from '@/types/partner'

export const Route = createFileRoute('/_layout/supplier-bills/$id/edit')({
  beforeLoad: requirePermission('purchase:edit'),
  component: SupplierBillEditPage,
})

function SupplierBillEditPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data: bill, isPending } = supplierBillHooks.useDetail(id)
  const { data: purchase, isPending: purchasePending } = purchaseHooks.useDetail(
    bill?.purchaseOrderId,
  )
  const update = supplierBillHooks.useUpdate()
  const toDetail = () => navigate({ to: '/supplier-bills/$id', params: { id } })

  if (!bill) {
    return isPending ? <Skeleton className="h-96 max-w-6xl" /> : <SupplierBillNotFound />
  }
  // 確定後は変更できない（経理が下書きに戻す）
  if (bill.status !== 'draft') return <Navigate to="/supplier-bills/$id" params={{ id }} replace />
  if (purchasePending) return <Skeleton className="h-96 max-w-6xl" />
  return (
    <PageContainer
      title={`${t('supplierBill.edit')}（${bill.billingMonth}）`}
      description={[
        bill.number,
        bill.partner && partnerLabel(bill.partner),
        bill.purchaseOrder && `${bill.purchaseOrder.code} ${bill.purchaseOrder.name}`,
      ]
        .filter(Boolean)
        .join(' · ')}
      back={`/supplier-bills/${bill.id}`}
    >
      {/* 已被他人修改（409）时框架刷新数据，表单随之重置为最新内容 */}
      <SupplierBillForm
        defaultValues={toFormValues(bill)}
        purchase={purchase}
        onSubmit={async (values) => {
          await update.mutateAsync({ id, data: values })
          await toDetail()
        }}
        onCancel={toDetail}
      />
    </PageContainer>
  )
}
