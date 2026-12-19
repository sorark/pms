import { createFileRoute, Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  Amount,
  DataTable,
  EnumTag,
  PageContainer,
  SearchForm,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { useEmployeeLabels } from '@/components/employee/use-employee-labels'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { useDepts } from '@/services/organization'
import { useSalaryOverview } from '@/services/salaries'
import { deptOptions } from '@/types/dept'
import { MONTH_PATTERN } from '@/types/invoice'
import { trimDecimal, type SalaryListRow } from '@/types/salary'

const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  month: z.string().regex(MONTH_PATTERN).optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  type: z.enum(['regular', 'contract']).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
})
type SalarySearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/salaries/')({
  validateSearch: (search: Record<string, unknown>): SalarySearch => searchSchema.parse(search),
  beforeLoad: requirePermission('payroll:view'),
  component: SalariesPage,
})

const EMPTY: SalaryListRow[] = []

/** 対象月の選択肢：12 か月前〜3 か月後 */
function monthChoices(selected?: string) {
  const now = currentMonth()
  const months = Array.from({ length: 16 }, (_, i) => shiftMonth(now, 3 - i))
  if (selected && !months.includes(selected)) months.push(selected)
  return months.map((m) => ({ value: m, label: m }))
}

/** 給与一覧：対象月に在籍している正社員・契約社員と、その月に適用される給与設定・住民税 */
function SalariesPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 20, month = currentMonth(), deptId, type, keyword } = search
  const { data, isFetching } = useSalaryOverview({ page, pageSize, month, deptId, type, keyword })
  const { data: depts = [] } = useDepts()
  const { typeMap } = useEmployeeLabels()
  const deptName = (id?: string | null) => depts.find((d) => d.id === id)?.name
  const f = (
    k:
      | 'baseSalary'
      | 'allowanceTotal'
      | 'fixedOvertime'
      | 'monthlyTotal'
      | 'healthStandard'
      | 'tax'
      | 'startMonth',
  ) => t(`salary.fields.${k}`)
  const setSearch = (patch: Partial<SalarySearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })
  const amount = (
    key: 'baseSalary' | 'allowanceTotal' | 'monthlyTotal' | 'healthStandard' | 'residentTax',
  ): DataTableColumnDef<SalaryListRow> => ({
    id: key,
    header: key === 'residentTax' ? t('salary.list.residentTax') : f(key),
    meta: { align: 'right', mobile: key === 'healthStandard' ? 'hidden' : undefined },
    cell: ({ row }) => {
      const v = row.original[key]
      return v != null && row.original.currency ? (
        <span className={key === 'monthlyTotal' ? 'font-medium' : undefined}>
          <Amount value={v} currency={row.original.currency} />
        </span>
      ) : (
        '-'
      )
    },
  })

  const columns: DataTableColumnDef<SalaryListRow>[] = [
    { accessorKey: 'code', header: t('employee.fields.code') },
    {
      id: 'name',
      header: t('employee.fields.name'),
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/employees/$id"
          params={{ id: row.original.employeeId }}
          className="font-medium text-primary hover:underline"
        >
          {row.original.name}
        </Link>
      ),
    },
    {
      id: 'type',
      header: t('employee.fields.type'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) => <EnumTag value={row.original.type} map={typeMap} />,
    },
    {
      id: 'dept',
      header: t('employee.fields.dept'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) => deptName(row.original.deptId) ?? '-',
    },
    amount('baseSalary'),
    amount('allowanceTotal'),
    {
      id: 'fixedOvertime',
      header: f('fixedOvertime'),
      meta: { align: 'right' },
      cell: ({ row }) =>
        row.original.fixedOvertimePay != null &&
        row.original.includedHours != null &&
        row.original.currency ? (
          <span className="tabular-nums">
            <Amount value={row.original.fixedOvertimePay} currency={row.original.currency} />
            <span className="ml-1 text-xs text-muted-foreground">
              {t('salary.includedHoursText', { hours: trimDecimal(row.original.includedHours) })}
            </span>
          </span>
        ) : (
          '-'
        ),
    },
    amount('monthlyTotal'),
    amount('healthStandard'),
    amount('residentTax'),
    {
      id: 'tax',
      header: f('tax'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) =>
        row.original.taxColumn
          ? t('salary.taxText', {
              column: t(`salary.taxColumns.${row.original.taxColumn}`),
              count: row.original.dependents ?? 0,
            })
          : '-',
    },
    {
      id: 'startMonth',
      header: f('startMonth'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) =>
        row.original.startMonth ?? <span className="text-warning">{t('salary.list.notSet')}</span>,
    },
  ]

  return (
    <PageContainer title={t('salary.list.title')} description={t('salary.list.description')}>
      <SearchForm
        fields={[
          { name: 'keyword', label: t('salary.list.keyword') },
          {
            name: 'month',
            label: t('salary.list.month'),
            type: 'select',
            options: monthChoices(month),
          },
          {
            name: 'deptId',
            label: t('employee.fields.dept'),
            type: 'combobox',
            options: deptOptions(depts),
          },
          {
            name: 'type',
            label: t('employee.fields.type'),
            type: 'select',
            options: (['regular', 'contract'] as const).map((v) => ({
              value: v,
              label: typeMap[v].label,
            })),
          },
        ]}
        values={{ keyword, month, deptId, type }}
        onSearch={(v) => setSearch({ ...(v as Partial<SalarySearch>), page: undefined })}
      />
      <DataTable
        columns={columns}
        data={data?.list ?? EMPTY}
        rowKey="employeeId"
        loading={isFetching}
        total={data?.total ?? 0}
        pagination={{ page, pageSize }}
        onPaginationChange={(p) => setSearch({ page: p.page, pageSize: p.pageSize })}
      />
    </PageContainer>
  )
}
