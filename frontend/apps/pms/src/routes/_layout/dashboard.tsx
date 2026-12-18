import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { useAccess } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import {
  BillingSection,
  MyTasks,
  OrderSection,
  ProfitSection,
} from '@/components/dashboard/dashboard-sections'
import { useDashboard } from '@/services/dashboard'

/** ホーム：自分の待ち作業（全員）、経営（profit:view）、受注（order:view）、請求・入金（invoice:view） */
export const Route = createFileRoute('/_layout/dashboard')({
  component: DashboardPage,
})

function DashboardPage() {
  const { t } = useTranslation()
  const can = useAccess()
  const { data } = useDashboard()
  return (
    <PageContainer title={t('dashboard.title')} description={t('dashboard.description')}>
      {!data ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <MyTasks me={data.me ?? null} />
            {data.orders && <OrderSection orders={data.orders} />}
            {data.billing && <BillingSection billing={data.billing} />}
          </div>
          {can('profit:view') && <ProfitSection />}
        </div>
      )}
    </PageContainer>
  )
}
