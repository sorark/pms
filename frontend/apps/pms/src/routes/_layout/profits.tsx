import { createFileRoute, Link } from '@tanstack/react-router'
import { DownloadIcon } from 'lucide-react'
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
import { z } from 'zod'
import { cn, requirePermission } from '@sorark/raku/core'
import { useLocale } from '@sorark/raku/i18n'
import {
  Amount,
  DataTable,
  PageContainer,
  SearchForm,
  SectionTitle,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { useSubmitJob } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { useDepts } from '@/services/organization'
import { projectRemoteOptions } from '@/services/projects'
import { profitsApi, useProfits } from '@/services/profits'
import { deptOptions } from '@/types/dept'
import { MONTH_PATTERN } from '@/types/invoice'
import {
  MAX_PROFIT_MONTHS,
  PROFIT_GROUPS,
  type ProfitAmounts,
  type ProfitQuery,
  type ProfitRow,
} from '@/types/profit'

const searchSchema = z.object({
  from: z.string().regex(MONTH_PATTERN).optional().catch(undefined),
  to: z.string().regex(MONTH_PATTERN).optional().catch(undefined),
  groupBy: z.enum(PROFIT_GROUPS).optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  projectId: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/profits')({
  validateSearch: (search: Record<string, unknown>): ProfitQuery => searchSchema.parse(search),
  beforeLoad: requirePermission('profit:view'),
  component: ProfitsPage,
})

const AMOUNT_KEYS = ['sales', 'cost', 'profit'] as const
type AmountKey = (typeof AMOUNT_KEYS)[number]

/** 月の選択肢：今月の 3 か月後〜36 か月前（新しい順） */
function monthChoices(selected?: string) {
  const now = currentMonth()
  const months = Array.from({ length: MAX_PROFIT_MONTHS + 4 }, (_, i) => shiftMonth(now, 3 - i))
  if (selected && !months.includes(selected)) months.push(selected)
  return months.map((m) => ({ value: m, label: m }))
}

/** 粗利がマイナスの値は目立たせる */
const negative = (v: string) => v.startsWith('-')

/** 月度粗利：売上（確定した請求書）− 原価（確定した仕入）を対象月で集計。推移・部署別 / 受注別 */
function ProfitsPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: depts = [] } = useDepts()
  const { data, isFetching } = useProfits(search)
  const exportCsv = useSubmitJob(() => profitsApi.export(search))
  const groupBy = search.groupBy ?? 'dept'
  const f = (k: AmountKey | 'rate' | 'dept' | 'project' | 'order' | 'month') =>
    t(`profit.fields.${k}`)

  const setSearch = (patch: ProfitQuery) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const amountColumn = (k: AmountKey) =>
    ({
      id: k,
      header: f(k),
      meta: { title: f(k), align: 'right', mobile: k === 'profit' ? undefined : 'hidden' },
      cell: ({ row }) => {
        const v = row.original.amounts[k]
        return (
          <Amount
            value={v}
            currency={row.original.currency}
            className={cn(
              k === 'profit' && 'font-semibold',
              negative(v) && 'text-destructive',
              Number(v) === 0 && 'text-muted-foreground',
            )}
          />
        )
      },
    }) satisfies DataTableColumnDef<ProfitRow>

  const columns: DataTableColumnDef<ProfitRow>[] = [
    {
      id: 'name',
      header: f(groupBy),
      meta: { title: f(groupBy), mobile: 'title' },
      cell: ({ row }) => {
        const r = row.original
        if (!r.id)
          return <span className="text-muted-foreground">{t(`profit.none.${groupBy}`)}</span>
        if (groupBy === 'order')
          return (
            <Link to="/orders/$id" params={{ id: r.id }} className="text-primary hover:underline">
              {r.code} {r.name}
            </Link>
          )
        // プロジェクト：そのプロジェクトの受注別に絞り込む
        if (groupBy === 'project')
          return (
            <button
              type="button"
              className="text-left text-primary hover:underline"
              onClick={() => setSearch({ groupBy: 'order', projectId: r.id ?? undefined })}
            >
              {r.code} {r.name}
            </button>
          )
        // 部署：その部署の受注別に絞り込む
        return (
          <button
            type="button"
            className="text-left text-primary hover:underline"
            onClick={() => setSearch({ groupBy: 'order', deptId: r.id ?? undefined })}
          >
            {r.name}
            <span className="ml-1 text-xs text-muted-foreground">{r.code}</span>
          </button>
        )
      },
    },
    ...AMOUNT_KEYS.map(amountColumn),
    {
      id: 'rate',
      header: f('rate'),
      meta: { title: f('rate'), align: 'right' },
      cell: ({ row }) => <Rate value={row.original.amounts.rate} />,
    },
  ]

  return (
    <PageContainer
      title={t('profit.title')}
      description={data ? t('profit.description', { from: data.from, to: data.to }) : undefined}
      extra={
        <Button variant="outline" disabled={exportCsv.isPending} onClick={() => exportCsv.mutate()}>
          <DownloadIcon />
          {t('profit.export')}
        </Button>
      }
    >
      <SearchForm
        fields={[
          {
            name: 'from',
            label: t('profit.from'),
            type: 'select',
            options: monthChoices(search.from),
          },
          { name: 'to', label: t('profit.to'), type: 'select', options: monthChoices(search.to) },
          {
            name: 'groupBy',
            label: t('profit.groupBy'),
            type: 'select',
            options: PROFIT_GROUPS.map((g) => ({ value: g, label: t(`profit.groups.${g}`) })),
          },
          { name: 'deptId', label: f('dept'), type: 'combobox', options: deptOptions(depts) },
          {
            name: 'projectId',
            label: f('project'),
            type: 'combobox',
            remote: projectRemoteOptions,
          },
        ]}
        values={search}
        onSearch={(v) => navigate({ search: v as ProfitQuery, replace: true })}
      />
      {!data ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="space-y-4">
          {data.totals.map((x) => (
            <section
              key={x.currency}
              aria-label={`${t('profit.total')} ${x.currency}`}
              data-testid="profit-totals"
              className="grid grid-cols-2 gap-3 md:grid-cols-4"
            >
              {AMOUNT_KEYS.map((k) => (
                <Card key={k} className="gap-1 py-3">
                  <CardContent className="space-y-1 px-4">
                    <div className="text-xs text-muted-foreground">{f(k)}</div>
                    <Amount
                      value={x.amounts[k]}
                      currency={x.currency}
                      className={cn(
                        'text-lg tabular-nums',
                        k === 'profit' && 'font-semibold',
                        negative(x.amounts[k]) && 'text-destructive',
                      )}
                    />
                  </CardContent>
                </Card>
              ))}
              <Card className="gap-1 py-3">
                <CardContent className="space-y-1 px-4">
                  <div className="text-xs text-muted-foreground">{f('rate')}</div>
                  <Rate value={x.amounts.rate} className="text-lg" />
                </CardContent>
              </Card>
            </section>
          ))}
          {data.totals.map((x) => (
            <Trend
              key={x.currency}
              currency={x.currency}
              months={data.months.filter((m) => m.currency === x.currency)}
              multiple={data.totals.length > 1}
            />
          ))}
          <section className="space-y-3" aria-label={t(`profit.groups.${groupBy}`)}>
            <SectionTitle as="h2" className="text-base">
              {t(`profit.groups.${groupBy}`)}
            </SectionTitle>
            <DataTable
              columns={columns}
              data={data.rows}
              rowKey={(r) => `${r.id ?? '-'}-${r.currency}`}
              loading={isFetching}
              emptyText={t('profit.empty')}
            />
          </section>
        </div>
      )}
    </PageContainer>
  )
}

function Rate({ value, className }: { value?: string | null; className?: string }) {
  if (value == null) return <span className={cn('text-muted-foreground', className)}>-</span>
  return (
    <span className={cn('tabular-nums', negative(value) && 'text-destructive', className)}>
      {value}%
    </span>
  )
}

/** 推移グラフ：売上・原価は棒、粗利は線（通貨ごと） */
function Trend({
  currency,
  months,
  multiple,
}: {
  currency: string
  months: { month: string; amounts: ProfitAmounts }[]
  multiple: boolean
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
  return (
    <Card data-testid="profit-trend">
      <CardHeader>
        <SectionTitle as="h2" className="text-base">
          {t('profit.trend.title')}
          {multiple && ` (${currency})`}
        </SectionTitle>
        <CardDescription>{t('profit.trend.description')}</CardDescription>
      </CardHeader>
      <CardContent className="h-72">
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
      </CardContent>
    </Card>
  )
}
