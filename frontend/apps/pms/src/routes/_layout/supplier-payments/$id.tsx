import { createFileRoute, Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { toFormValues } from '@/components/supplier-payment/form-values'
import { SupplierPaymentForm } from '@/components/supplier-payment/supplier-payment-form'
import { supplierPaymentHooks, useRefreshBills } from '@/services/supplier-payments'
import { partnerLabel } from '@/types/partner'

export const Route = createFileRoute('/_layout/supplier-payments/$id')({
  beforeLoad: requirePermission('payable:edit'),
  component: SupplierPaymentEditPage,
})

function SupplierPaymentEditPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data: payment, isPending } = supplierPaymentHooks.useDetail(id)
  const update = supplierPaymentHooks.useUpdate()
  const refresh = useRefreshBills()
  const toList = () => navigate({ to: '/supplier-payments' })

  if (!payment) {
    return isPending ? (
      <Skeleton className="h-96 max-w-5xl" />
    ) : (
      <div className="flex flex-col items-center gap-4 rounded-xl border py-16 text-center">
        <p className="text-muted-foreground">{t('supplierPayment.notFound')}</p>
        <Button asChild variant="outline">
          <Link to="/supplier-payments">{t('supplierPayment.backToList')}</Link>
        </Button>
      </div>
    )
  }
  return (
    <PageContainer
      title={t('supplierPayment.edit')}
      description={`${payment.paymentDate} · ${partnerLabel(payment.partner)}`}
      back="/supplier-payments"
    >
      {/* 已被他人修改（409）时框架刷新数据，表单随之重置为最新内容 */}
      <SupplierPaymentForm
        key={payment.version}
        defaultValues={toFormValues(payment)}
        paymentId={payment.id}
        onSubmit={async (values) => {
          await update.mutateAsync({ id, data: values })
          await refresh()
          await toList()
        }}
        onCancel={toList}
      />
    </PageContainer>
  )
}
