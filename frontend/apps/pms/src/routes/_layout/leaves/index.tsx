import { createFileRoute, Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  DataTable,
  EnumTag,
  PageContainer,
  SearchForm,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { useEmployeeLabels } from '@/components/employee/use-employee-labels'
import { useDepts } from '@/services/organization'
import { useLeaveList } from '@/services/leave'
import { deptOptions } from '@/types/dept'
import type { LeaveRow } from '@/types/leave'

const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
})
type LeaveSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/leaves/')({
  validateSearch: (search: Record<string, unknown>): LeaveSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('leave:view'),
  component: LeavesPage,
})

const EMPTY: LeaveRow[] = []
/** 30.0 → 30、2.5 → 2.5 */
const days = (d: string) => String(Number(d))

/** 年休一覧：在籍している正社員・契約社員の付与・取得・残日数 */
function LeavesPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 20, deptId, keyword } = search
  const { data, isFetching } = useLeaveList({ page, pageSize, deptId, keyword })
  const { data: depts } = useDepts()
  const { typeMap } = useEmployeeLabels()
  const f = (
    k:
      'employee' | 'dept' | 'hireDate' | 'granted' | 'used' | 'pending' | 'remaining' | 'nextGrant',
  ) => t(`leave.fields.${k}`)
  const setSearch = (patch: Partial<LeaveSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<LeaveRow>[] = [
    { accessorKey: 'employeeCode', header: t('employee.fields.code') },
    {
      id: 'employee',
      header: f('employee'),
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/leaves/$employeeId"
          params={{ employeeId: row.original.employeeId }}
          className="font-medium text-primary hover:underline"
        >
          {row.original.employeeName}
        </Link>
      ),
    },
    {
      id: 'type',
      header: t('employee.fields.type'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) => <EnumTag value={row.original.employeeType} map={typeMap} />,
    },
    { id: 'dept', header: f('dept'), cell: ({ row }) => row.original.deptName ?? '-' },
    { accessorKey: 'hireDate', header: f('hireDate'), meta: { mobile: 'hidden' } },
    {
      id: 'granted',
      header: f('granted'),
      meta: { align: 'right' },
      cell: ({ row }) => days(row.original.balance.granted),
    },
    {
      id: 'used',
      header: f('used'),
      meta: { align: 'right' },
      cell: ({ row }) => days(row.original.balance.used),
    },
    {
      id: 'pending',
      header: f('pending'),
      meta: { align: 'right' },
      cell: ({ row }) =>
        Number(row.original.balance.pending) ? days(row.original.balance.pending) : '-',
    },
    {
      id: 'remaining',
      header: f('remaining'),
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span className="font-medium">{days(row.original.balance.remaining)}</span>
      ),
    },
    {
      id: 'nextGrant',
      header: f('nextGrant'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) =>
        row.original.nextGrantDate
          ? t('leave.nextGrantText', {
              date: row.original.nextGrantDate,
              days: days(row.original.nextGrantDays ?? '0'),
            })
          : '-',
    },
  ]

  return (
    <PageContainer title={t('leave.title')} description={t('leave.description')}>
      <SearchForm
        fields={[
          { name: 'keyword', label: t('leave.keyword') },
          { name: 'deptId', label: f('dept'), type: 'combobox', options: deptOptions(depts ?? []) },
        ]}
        values={{ keyword, deptId }}
        onSearch={(v) => setSearch({ ...(v as Partial<LeaveSearch>), page: undefined })}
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
