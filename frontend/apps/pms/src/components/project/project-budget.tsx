import { Link } from '@tanstack/react-router'
import { PencilIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { currencyOptions, useMoneySettings } from '@sorark/raku/core'
import {
  Access,
  Amount,
  DataTable,
  ModalForm,
  SectionTitle,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { useProjectBudget, useUpdateProjectBudget } from '@/services/projects'
import { projectBudgetFormSchema, type Project, type ProjectBudget } from '@/types/project'

type MonthRow = ProjectBudget['months'][number]

/**
 * プロジェクトの予算・実績（粗利の参照権限 profit:view）。予算の設定は project:edit。
 * 実績・粗利・消化率は後台で計算した値を表示するだけ
 */
export function ProjectBudgetCard({ project }: { project: Project }) {
  const { t, i18n } = useTranslation()
  const { data } = useProjectBudget(project.id)
  const update = useUpdateProjectBudget(project.id)
  const money = useMoneySettings()
  const [editing, setEditing] = useState(false)
  const b = (key: string) => t(`project.budget.${key}` as 'project.budget.title')

  return (
    <Card className="gap-4" data-testid="project-budget">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {b('title')}
          </SectionTitle>
          <CardDescription>{b('description')}</CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          <Access permission="project:edit">
            <Button variant="outline" size="sm" onClick={() => setEditing(true)} disabled={!data}>
              <PencilIcon />
              {b('edit')}
            </Button>
          </Access>
          <Button asChild variant="outline" size="sm">
            <Link to="/profits" search={{ projectId: project.id, groupBy: 'order' }}>
              {b('detail')}
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {!data ? <Skeleton className="h-32" /> : <BudgetBody data={data} />}
      </CardContent>
      {data && (
        <ModalForm
          title={b('edit')}
          open={editing}
          onOpenChange={setEditing}
          schema={projectBudgetFormSchema}
          fields={[
            {
              name: 'currency',
              label: t('order.fields.currency'),
              type: 'select',
              options: currencyOptions(money.currencies, i18n.language),
              hidden: () => !money.multiple,
            },
            {
              name: 'sales',
              label: b('sales'),
              type: 'amount',
              currency: (v) => v.currency ?? money.defaultCurrency,
            },
            {
              name: 'cost',
              label: b('cost'),
              type: 'amount',
              currency: (v) => v.currency ?? money.defaultCurrency,
            },
            { name: 'hours', label: b('hours'), description: b('hints.hours') },
          ]}
          defaultValues={{
            sales: data.budgetSales ?? '',
            cost: data.budgetCost ?? '',
            hours: data.budgetHours ?? '',
            currency: data.currency,
            version: data.version,
          }}
          onSubmit={(values) => update.mutateAsync(values)}
        />
      )}
    </Card>
  )
}

function BudgetBody({ data: d }: { data: ProjectBudget }) {
  const { t } = useTranslation()
  const b = (key: string) => t(`project.budget.${key}` as 'project.budget.title')
  const money = (v?: string | null) =>
    v == null ? (
      <span className="text-muted-foreground">{b('noBudget')}</span>
    ) : (
      <Amount value={v} currency={d.currency} className="tabular-nums" />
    )
  const hours = (v?: string | null) =>
    v == null ? (
      <span className="text-muted-foreground">{b('noBudget')}</span>
    ) : (
      <span className="tabular-nums">{v}</span>
    )
  const rate = (v?: string | null) => (v == null ? '-' : `${v}%`)
  const rows = [
    {
      key: 'sales',
      budget: money(d.budgetSales),
      actual: money(d.actual.sales),
      rate: rate(d.salesRate),
    },
    {
      key: 'cost',
      budget: money(d.budgetCost),
      actual: money(d.actual.cost),
      rate: rate(d.costRate),
    },
    { key: 'profit', budget: money(d.budgetProfit), actual: money(d.actual.profit), rate: '' },
    {
      key: 'hours',
      budget: hours(d.budgetHours),
      actual: hours(d.actual.hours),
      rate: rate(d.hoursRate),
    },
  ]
  const breakdown = (['purchaseCost', 'expenseCost', 'laborCost'] as const).map((k) => ({
    key: k,
    value: d.actual[k],
  }))
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="project-budget-summary">
          <thead>
            <tr className="border-b text-muted-foreground">
              <th className="py-2 text-left font-medium" />
              <th className="py-2 text-right font-medium">{b('budget')}</th>
              <th className="py-2 text-right font-medium">{b('actual')}</th>
              <th className="py-2 text-right font-medium">{b('rate')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b last:border-0">
                <th className="py-2 text-left font-medium">{b(r.key)}</th>
                <td className="py-2 text-right">{r.budget}</td>
                <td className="py-2 text-right">{r.actual}</td>
                <td className="py-2 text-right tabular-nums">{r.rate}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="grid grid-cols-3 gap-3 rounded-md bg-muted/50 p-3 text-sm">
        {breakdown.map((x) => (
          <div key={x.key} className="space-y-1">
            <dt className="text-xs text-muted-foreground">{b(x.key)}</dt>
            <dd>
              <Amount value={x.value} currency={d.currency} className="tabular-nums" />
            </dd>
          </div>
        ))}
      </dl>
      {Number(d.unratedHours) > 0 && (
        <p
          className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm"
          data-testid="project-budget-unrated"
        >
          {t('project.budget.unrated', { hours: d.unratedHours })}
        </p>
      )}
      <MonthTable data={d} />
    </>
  )
}

function MonthTable({ data: d }: { data: ProjectBudget }) {
  const { t } = useTranslation()
  const b = (key: string) => t(`project.budget.${key}` as 'project.budget.title')
  const amount = (key: 'sales' | 'purchaseCost' | 'expenseCost' | 'laborCost' | 'profit') =>
    ({
      id: key,
      header: b(key),
      meta: { align: 'right' },
      cell: ({ row }) => <Amount value={row.original.actual[key]} currency={d.currency} />,
    }) satisfies DataTableColumnDef<MonthRow>
  const columns: DataTableColumnDef<MonthRow>[] = [
    { accessorKey: 'month', header: b('month'), meta: { mobile: 'title' } },
    amount('sales'),
    amount('purchaseCost'),
    amount('expenseCost'),
    amount('laborCost'),
    amount('profit'),
    {
      id: 'hours',
      header: b('hours'),
      meta: { align: 'right' },
      cell: ({ row }) => <span className="tabular-nums">{row.original.actual.hours}</span>,
    },
  ]
  if (d.months.length === 0) return <p className="text-sm text-muted-foreground">{b('empty')}</p>
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{b('months')}</h3>
      <DataTable
        columns={columns}
        data={d.months}
        paginate={false}
        columnToggle={false}
        mobileLayout="table"
      />
    </div>
  )
}
