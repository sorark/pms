import { createFileRoute } from '@tanstack/react-router'
import { TrendingDownIcon, TrendingUpIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { PageContainer } from '@raku/framework/pro'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@raku/framework/ui/card'
import { Skeleton } from '@raku/framework/ui/skeleton'
import { useLocale } from '@raku/framework/i18n'
import { cn } from '@raku/framework/core'
import { useDashboardStats } from '@/services/dashboard'

export const Route = createFileRoute('/_layout/dashboard')({
  component: DashboardPage,
})

function DashboardPage() {
  const { t } = useTranslation()
  const { formatNumber } = useLocale()
  const { data, isLoading } = useDashboardStats()

  return (
    <PageContainer title={t('dashboard.title')} description={t('dashboard.description')}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {isLoading
          ? Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))
          : data?.cards.map((c) => (
              <Card key={c.key} className="gap-2">
                <CardHeader>
                  <CardDescription>{t(`dashboard.cards.${c.key}`)}</CardDescription>
                  <CardTitle className="text-2xl tabular-nums">{formatNumber(c.value)}</CardTitle>
                </CardHeader>
                <CardContent
                  className={cn(
                    'flex items-center gap-1 text-xs',
                    c.delta >= 0 ? 'text-success' : 'text-destructive',
                  )}
                >
                  {c.delta >= 0 ? (
                    <TrendingUpIcon className="size-3.5" />
                  ) : (
                    <TrendingDownIcon className="size-3.5" />
                  )}
                  {formatNumber(c.delta / 100, {
                    style: 'percent',
                    maximumFractionDigits: 1,
                    signDisplay: 'always',
                  })}{' '}
                  {t('dashboard.vsYesterday')}
                </CardContent>
              </Card>
            ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('dashboard.trendTitle')}</CardTitle>
          <CardDescription>{t('dashboard.trendDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="h-80">
          {isLoading ? (
            <Skeleton className="h-full w-full" />
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.trend} margin={{ left: -16, right: 8 }}>
                <defs>
                  <linearGradient id="fillVisits" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="fillOrders" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                  stroke="var(--muted-foreground)"
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                  stroke="var(--muted-foreground)"
                  tickFormatter={(v: number) => formatNumber(v)}
                />
                <Tooltip
                  formatter={(v) => (typeof v === 'number' ? formatNumber(v) : v)}
                  contentStyle={{
                    background: 'var(--popover)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    color: 'var(--popover-foreground)',
                  }}
                />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="visits"
                  name={t('dashboard.visits')}
                  stroke="var(--chart-1)"
                  fill="url(#fillVisits)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="orders"
                  name={t('dashboard.orders')}
                  stroke="var(--chart-2)"
                  fill="url(#fillOrders)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  )
}
