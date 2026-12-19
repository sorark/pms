import { useTranslation } from 'react-i18next'
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { cn } from '@sorark/raku/core'
import { useLocale } from '@sorark/raku/i18n'
import { SectionTitle } from '@sorark/raku/pro'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { negative, type ProfitAmounts } from '@/types/profit'

/** 粗利率（% 表示、マイナスは赤） */
export function Rate({ value, className }: { value?: string | null; className?: string }) {
  if (value == null) return <span className={cn('text-muted-foreground', className)}>-</span>
  return (
    <span className={cn('tabular-nums', negative(value) && 'text-destructive', className)}>
      {value}%
    </span>
  )
}

/** 推移グラフ：売上・原価は棒、粗利は線（通貨ごと） */
export function ProfitTrend({
  currency,
  months,
  multiple,
  bare,
}: {
  currency: string
  months: { month: string; amounts: ProfitAmounts }[]
  multiple: boolean
  /** カードで囲まずにグラフだけ（他のカードの中に置くとき） */
  bare?: boolean
}) {
  const { t } = useTranslation()
  const { formatAmount } = useLocale()
  // グラフ表示のための数値化（計算はしない）
  const data = months.map((m) => ({
    month: m.month,
    sales: Number(m.amounts.sales),
    cost: Number(m.amounts.cost),
    profit: Number(m.amounts.profit),
  }))
  const format = (v: unknown) =>
    typeof v === 'number' ? formatAmount(String(v), { currency }) : String(v)
  const chart = (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ left: 8, right: 8 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="month"
          tickLine={false}
          axisLine={false}
          fontSize={12}
          stroke="var(--muted-foreground)"
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          fontSize={12}
          width={80}
          stroke="var(--muted-foreground)"
          tickFormatter={(v: number) => format(v)}
        />
        <Tooltip
          formatter={(v) => format(v)}
          contentStyle={{
            background: 'var(--popover)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            color: 'var(--popover-foreground)',
          }}
        />
        <Legend />
        <Bar
          dataKey="sales"
          name={t('profit.fields.sales')}
          fill="var(--chart-1)"
          radius={[4, 4, 0, 0]}
        />
        <Bar
          dataKey="cost"
          name={t('profit.fields.cost')}
          fill="var(--chart-2)"
          radius={[4, 4, 0, 0]}
        />
        <Line
          dataKey="profit"
          name={t('profit.fields.profit')}
          stroke="var(--chart-3)"
          strokeWidth={2}
          dot={{ r: 3 }}
        />
      </ComposedChart>
    </ResponsiveContainer>
  )
  if (bare)
    return (
      <div data-testid="profit-trend" className="space-y-2">
        <div className="text-xs font-medium text-muted-foreground">
          {t('profit.trend.title')}
          {multiple && ` (${currency})`}
        </div>
        <div className="h-64">{chart}</div>
      </div>
    )
  return (
    <Card data-testid="profit-trend">
      <CardHeader>
        <SectionTitle as="h2" className="text-base">
          {t('profit.trend.title')}
          {multiple && ` (${currency})`}
        </SectionTitle>
        <CardDescription>{t('profit.trend.description')}</CardDescription>
      </CardHeader>
      <CardContent className="h-72">{chart}</CardContent>
    </Card>
  )
}
