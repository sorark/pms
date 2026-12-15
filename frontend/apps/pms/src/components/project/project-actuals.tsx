import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { Amount, DataTable, EnumTag, SectionTitle, type DataTableColumnDef } from '@sorark/raku/pro'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { EXPENSE_PATHS } from '@/components/expense/paths'
import { useExpenseLabels } from '@/components/expense/use-expense-labels'
import { useWorktimeLabels } from '@/components/worktime/use-worktime-labels'
import { useProjectActuals, type ProjectActuals } from '@/services/projects'
import type { ExpenseKind, ExpenseState } from '@/types/expense'
import type { Project } from '@/types/project'
import type { WorkCategory } from '@/types/worktime'

type WorkRow = NonNullable<ProjectActuals['work']>[number]
type ExpenseRow = NonNullable<ProjectActuals['expenses']>[number]

/**
 * プロジェクトの実績：作業時間（受注明細の作業と社内開発・提案、作業時間の参照・承認権限）と
 * 経費（承認済み以降の明細、経費の参照・承認・支払権限）。権限がない部分は表示しない
 */
export function ProjectActualsCards({ project }: { project: Project }) {
  const { data } = useProjectActuals(project.id)
  if (!data) return null
  return (
    <>
      {data.work && (
        <WorkCard
          rows={data.work}
          approved={data.approvedHours ?? '0'}
          pending={data.pendingHours ?? '0'}
        />
      )}
      {data.expenses && <ExpenseCard rows={data.expenses} totals={data.expenseTotals ?? []} />}
    </>
  )
}

function CardFrame({
  title,
  description,
  testId,
  children,
}: {
  title: string
  description: string
  testId: string
  children: React.ReactNode
}) {
  return (
    <Card className="gap-4" data-testid={testId}>
      <CardHeader className="space-y-1.5">
        <SectionTitle as="h2" className="text-base">
          {title}
        </SectionTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function WorkCard({
  rows,
  approved,
  pending,
}: {
  rows: WorkRow[]
  approved: string
  pending: string
}) {
  const { t } = useTranslation()
  const { f, categoryLabel, hoursText } = useWorktimeLabels()
  const columns: DataTableColumnDef<WorkRow>[] = [
    { accessorKey: 'month', header: f.month, meta: { title: f.month } },
    {
      id: 'employee',
      header: f.employee,
      meta: { title: f.employee, mobile: 'title' },
      cell: ({ row }) => `${row.original.employeeCode} ${row.original.employeeName}`,
    },
    {
      id: 'category',
      header: f.category,
      meta: { title: f.category },
      cell: ({ row }) => categoryLabel(row.original.category as WorkCategory),
    },
    {
      id: 'hours',
      header: f.hours,
      meta: { title: f.hours, align: 'right' },
      cell: ({ row }) => <span className="tabular-nums">{hoursText(row.original.hours)}</span>,
    },
    {
      id: 'approved',
      header: f.status,
      meta: { title: f.status },
      cell: ({ row }) =>
        row.original.approved ? t('project.actuals.approved') : t('project.actuals.notApproved'),
    },
  ]
  return (
    <CardFrame
      title={t('project.actuals.workTitle')}
      description={t('project.actuals.workDescription', {
        approved: hoursText(approved),
        pending: hoursText(pending),
      })}
      testId="project-work"
    >
      <DataTable
        columns={columns}
        data={rows}
        rowKey={(r) => `${r.month}-${r.employeeId}-${r.category}-${r.approved}`}
        emptyText={t('project.actuals.workEmpty')}
      />
    </CardFrame>
  )
}

function ExpenseCard({
  rows,
  totals,
}: {
  rows: ExpenseRow[]
  totals: NonNullable<ProjectActuals['expenseTotals']>
}) {
  const { t } = useTranslation()
  const { f, lf, stateMap, categoryMap } = useExpenseLabels()
  // 旅費交通費の日当は経費の区分にないため追加する
  const costCategoryMap = {
    ...categoryMap,
    per_diem: { label: t('travel.perDiem'), color: 'default' as const },
  }
  const columns: DataTableColumnDef<ExpenseRow>[] = [
    { accessorKey: 'expenseDate', header: lf.expenseDate, meta: { title: lf.expenseDate } },
    {
      id: 'number',
      header: f.number,
      meta: { title: f.number, mobile: 'hidden' },
      cell: ({ row }) => (
        <Link
          to={EXPENSE_PATHS[row.original.kind as ExpenseKind].detail}
          params={{ id: row.original.claimId }}
          className="text-primary hover:underline"
        >
          {row.original.number}
        </Link>
      ),
    },
    {
      id: 'employee',
      header: f.employee,
      meta: { title: f.employee },
      cell: ({ row }) => row.original.employeeName,
    },
    {
      id: 'category',
      header: lf.category,
      meta: { title: lf.category },
      cell: ({ row }) => <EnumTag value={row.original.category} map={costCategoryMap} />,
    },
    {
      accessorKey: 'description',
      header: lf.description,
      meta: { title: lf.description, mobile: 'title' },
    },
    {
      id: 'amount',
      header: lf.amount,
      meta: { title: lf.amount, align: 'right' },
      cell: ({ row }) => <Amount value={row.original.amount} currency={row.original.currency} />,
    },
    {
      id: 'status',
      header: f.status,
      meta: { title: f.status },
      cell: ({ row }) => <EnumTag value={row.original.status as ExpenseState} map={stateMap} />,
    },
  ]
  return (
    <CardFrame
      title={t('project.actuals.expenseTitle')}
      description={t('project.actuals.expenseDescription')}
      testId="project-expenses"
    >
      <div className="space-y-2">
        <DataTable
          columns={columns}
          data={rows}
          rowKey={(r) => `${r.claimId}-${r.expenseDate}-${r.description}-${r.amount}`}
          emptyText={t('project.actuals.expenseEmpty')}
        />
        {totals.map((x) => (
          <p key={x.currency} className="text-right text-sm">
            {t('project.actuals.expenseTotal')}{' '}
            <Amount value={x.amount} currency={x.currency} className="font-semibold" />
          </p>
        ))}
      </div>
    </CardFrame>
  )
}
