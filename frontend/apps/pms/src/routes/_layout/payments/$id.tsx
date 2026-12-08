import { createFileRoute, Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { toFormValues } from '@/components/payment/form-values'
import { PaymentForm } from '@/components/payment/payment-form'
import { paymentHooks, useRefreshInvoices } from '@/services/payments'
import { partnerLabel } from '@/types/partner'

export const Route = createFileRoute('/_layout/payments/$id')({
  beforeLoad: requirePermission('payment:edit'),
  component: PaymentEditPage,
})

function PaymentEditPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data: payment, isPending } = paymentHooks.useDetail(id)
  const update = paymentHooks.useUpdate()
  const refreshInvoices = useRefreshInvoices()
  const toList = () => navigate({ to: '/payments' })

  if (!payment) {
    return isPending ? (
      <Skeleton className="h-96 max-w-5xl" />
    ) : (
      <div className="flex flex-col items-center gap-4 rounded-xl border py-16 text-center">
        <p className="text-muted-foreground">{t('payment.notFound')}</p>
        <Button asChild variant="outline">
          <Link to="/payments">{t('payment.backToList')}</Link>
        </Button>
      </div>
    )
  }
  return (
    <PageContainer
      title={t('payment.edit')}
      description={`${payment.paymentDate} · ${partnerLabel(payment.partner)}`}
      back="/payments"
    >
      {/* 已被他人修改（409）时框架刷新数据，表单随之重置为最新内容 */}
      <PaymentForm
        key={payment.version}
        defaultValues={toFormValues(payment)}
        paymentId={payment.id}
        onSubmit={async (values) => {
          await update.mutateAsync({ id, data: values })
          await refreshInvoices()
          await toList()
        }}
        onCancel={toList}
      />
    </PageContainer>
  )
}
