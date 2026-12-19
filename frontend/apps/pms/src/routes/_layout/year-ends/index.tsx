import { createFileRoute, Link } from '@tanstack/react-router'
import { FileTextIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  Amount,
  DataTable,
  EnumTag,
  mapToOptions,
  PageContainer,
  SearchForm,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { useEmployeeLabels } from '@/components/employee/use-employee-labels'
import { useYearEndLabels } from '@/components/year-end/use-year-end-labels'
import { useDepts } from '@/services/organization'
import { openWithholdingSlips, useYearEndList } from '@/services/year-end'
import { Button } from '@sorark/raku/ui/button'
import { deptOptions } from '@/types/dept'
import { YEAR_END_STATES, type YearEndRow } from '@/types/year-end'

const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  year: z.coerce.number().int().min(2000).max(2100).optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  status: z.enum(YEAR_END_STATES).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
})
type YearEndSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/year-ends/')({
  validateSearch: (search: Record<string, unknown>): YearEndSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('payroll:view'),
  component: YearEndsPage,
})

const EMPTY: YearEndRow[] = []

const thisYear = () =>
  Number(
    new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date()).slice(0, 4),
  )

/** 年末調整の一覧：対象年の 12 月 31 日に在籍する正社員・契約社員ごとの申告の提出状況 */
function YearEndsPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 20, year = thisYear(), deptId, status, keyword } = search
  const { data, isFetching } = useYearEndList({ page, pageSize, year, deptId, status, keyword })
  const { data: depts } = useDepts()
  const { stateMap } = useYearEndLabels()
  const { typeMap } = useEmployeeLabels()
  const f = (k: string) => t(`yearEnd.fields.${k}` as never)
  const years = [thisYear() + 1, thisYear(), thisYear() - 1, thisYear() - 2]
  if (!years.includes(year)) years.push(year)

  const setSearch = (patch: Partial<YearEndSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<YearEndRow>[] = [
    { accessorKey: 'employeeCode', header: t('employee.fields.code') },
    {
      id: 'employee',
      header: f('employee'),
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/year-ends/$employeeId"
          params={{ employeeId: row.original.employeeId }}
          search={{ year }}
          className="font-medium text-primary hover:underline"
        >
          {row.original.employeeName}
        </Link>
      ),
    },
    {
      id: 'type',
      header: t('employee.fields.type'),
      cell: ({ row }) => <EnumTag value={row.original.employeeType} map={typeMap} />,
    },
    { id: 'dept', header: f('dept'), cell: ({ row }) => row.original.deptName ?? '-' },
    { accessorKey: 'dependents', header: f('dependentCount'), meta: { align: 'right' } },
    {
      id: 'status',
      header: f('status'),
      cell: ({ row }) => <EnumTag value={row.original.status} map={stateMap} />,
    },
    {
      id: 'difference',
      header: t('yearEnd.result.difference'),
      meta: { align: 'right' },
      cell: ({ row }) =>
        row.original.difference == null ? (
          '-'
        ) : (
          <Amount value={row.original.difference} currency="JPY" />
        ),
    },
    {
      id: 'updatedAt',
      header: f('updatedAt'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) =>
        row.original.updatedAt ? <UpdatedInfo at={row.original.updatedAt} /> : '-',
    },
  ]

  return (
    <PageContainer
      title={t('yearEnd.listTitle')}
      description={t('yearEnd.listDescription')}
      extra={
        <Button
          variant="outline"
          title={t('yearEnd.withholdingSlipsHint')}
          onClick={() => void openWithholdingSlips(year, deptId)}
        >
          <FileTextIcon />
          {t('yearEnd.withholdingSlips')}
        </Button>
      }
    >
      <SearchForm
        fields={[
          { name: 'keyword', label: t('yearEnd.keyword') },
          {
            name: 'year',
            label: f('year'),
            type: 'select',
            options: years.map((y) => ({
              value: String(y),
              label: t('yearEnd.yearLabel', { year: y }),
            })),
          },
          { name: 'deptId', label: f('dept'), type: 'combobox', options: deptOptions(depts ?? []) },
          { name: 'status', label: f('status'), type: 'select', options: mapToOptions(stateMap) },
        ]}
        values={{ keyword, year: String(year), deptId, status }}
        onSearch={(v) => {
          const { year: y, ...rest } = v as Partial<YearEndSearch> & { year?: string }
          setSearch({ ...rest, year: y ? Number(y) : undefined, page: undefined })
        }}
      />
      <DataTable
        key={`${year}|${deptId ?? ''}|${status ?? ''}|${keyword ?? ''}|${page}|${pageSize}`}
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
