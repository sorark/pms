import { createFileRoute } from '@tanstack/react-router'
import { format } from 'date-fns'
import { useTranslation } from 'react-i18next'
import { useAccess, useAuthStore } from '@sorark/raku/core'
import { useLocale } from '@sorark/raku/i18n'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import {
  BillingSection,
  MyTasks,
  OrderSection,
  ProfitSection,
} from '@/components/dashboard/dashboard-sections'
import { DashboardStats } from '@/components/dashboard/dashboard-stats'
import { useDashboard } from '@/services/dashboard'

/** ホーム：自分の待ち作業（全員）、経営（profit:view）、受注（order:view）、請求・入金（invoice:view） */
export const Route = createFileRoute('/_layout/dashboard')({
  component: DashboardPage,
})

function DashboardPage() {
  const { t } = useTranslation()
  const can = useAccess()
  const { data } = useDashboard()
  const user = useAuthStore((s) => s.user)
  const { dateLocale } = useLocale()
  const now = new Date()
  const hour = now.getHours()
  // 経営・請求があれば受注は左の列、なければ右の列に置いて左右の高さをそろえる
  const showProfit = can('profit:view')
  const right = !!data && !showProfit && !data.billing
  const greeting = hour < 11 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  return (
    <PageContainer
      title={t(`dashboard.greeting.${greeting}`, { name: user?.name ?? '' })}
      description={t('dashboard.today', {
        date: format(now, 'PPPP', { locale: dateLocale }),
      })}
    >
      {!data ? (
        <div className="space-y-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-96" />
        </div>
      ) : (
        <div className="space-y-4">
          <DashboardStats data={data} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <MyTasks me={data.me ?? null} />
              {data.orders && !right && <OrderSection orders={data.orders} />}
            </div>
            <div className="space-y-4">
              {data.orders && right && <OrderSection orders={data.orders} />}
              {showProfit && <ProfitSection />}
              {data.billing && <BillingSection billing={data.billing} />}
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  )
}
