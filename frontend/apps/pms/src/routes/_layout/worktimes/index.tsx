import { useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { BellIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  ConfirmButton,
  DataTable,
  EnumTag,
  mapToOptions,
  PageContainer,
  SearchForm,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { useEmployeeLabels } from '@/components/employee/use-employee-labels'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { useWorktimeLabels } from '@/components/worktime/use-worktime-labels'
import { useDepts } from '@/services/organization'
import { useRemindUnsubmitted, useWorkMonthList } from '@/services/worktime'
import { deptOptions } from '@/types/dept'
import { MONTH_PATTERN } from '@/types/invoice'
import { WORK_MONTH_STATES, type WorkMonthRow } from '@/types/worktime'

const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  month: z.string().regex(MONTH_PATTERN).optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  status: z.enum(WORK_MONTH_STATES).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
})
type WorktimeSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/worktimes/')({
  validateSearch: (search: Record<string, unknown>): WorktimeSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('worktime:view'),
  component: WorktimesPage,
})

const EMPTY: WorkMonthRow[] = []

/** 選べる月：今月を中心に前 12 か月・後 1 か月（URL の月がそれ以外でも選択肢に入れる） */
function monthChoices(selected?: string) {
  const now = currentMonth()
  const months = Array.from({ length: 14 }, (_, i) => shiftMonth(now, 1 - i))
  if (selected && !months.includes(selected)) months.push(selected)
  return months.map((m) => ({ value: m, label: m }))
}

/** 作業時間一覧：在籍している社員ごとの月の作業時間と提出状況（作業表がない社員は未提出） */
function WorktimesPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 20, month = currentMonth(), deptId, status, keyword } = search
  const { data, isFetching } = useWorkMonthList({ page, pageSize, month, deptId, status, keyword })
  const { data: depts } = useDepts()
  const { f, stateMap, hoursText } = useWorktimeLabels()
  const { typeMap } = useEmployeeLabels()
  const remind = useRemindUnsubmitted()
  const [selected, setSelected] = useState<WorkMonthRow[]>([])

  const setSearch = (patch: Partial<WorktimeSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<WorkMonthRow>[] = [
    { accessorKey: 'employeeCode', header: t('employee.fields.code') },
    {
      id: 'employee',
      header: f.employee,
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/worktimes/$employeeId"
          params={{ employeeId: row.original.employeeId }}
          search={{ month }}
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
    { id: 'dept', header: f.dept, cell: ({ row }) => row.original.deptName ?? '-' },
    // プロジェクト別の時間（受注作業は受注のプロジェクト）
    {
      id: 'projects',
      header: f.project,
      meta: { mobile: 'hidden' },
      cell: ({ row }) =>
        row.original.projects.length ? (
          <ul className="max-w-56 space-y-0.5 whitespace-normal">
            {row.original.projects.map((p) => (
              <li key={p.id}>
                <Link
                  to="/projects/$id"
                  params={{ id: p.id }}
                  className="text-primary hover:underline"
                >
                  {p.name}
                </Link>
                <span className="ml-1.5 text-muted-foreground tabular-nums">
                  {hoursText(p.hours)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          '-'
        ),
    },
    { accessorKey: 'days', header: f.days, meta: { align: 'right' } },
    {
      id: 'totalHours',
      header: f.totalHours,
      meta: { align: 'right' },
      cell: ({ row }) => hoursText(row.original.totalHours),
    },
    {
      id: 'overtimeHours',
      header: f.overtimeHours,
      meta: { align: 'right' },
      cell: ({ row }) => hoursText(row.original.overtimeHours),
    },
    {
      id: 'holidayHours',
      header: f.holidayHours,
      meta: { align: 'right', mobile: 'hidden' },
      cell: ({ row }) => hoursText(row.original.holidayHours),
    },
    {
      id: 'leaveDays',
      header: f.leaveDays,
      meta: { align: 'right', mobile: 'hidden' },
      cell: ({ row }) => (Number(row.original.leaveDays) ? Number(row.original.leaveDays) : '-'),
    },
    {
      id: 'utilization',
      header: () => <span title={t('worktime.utilizationHint')}>{f.utilization}</span>,
      meta: { align: 'right', title: f.utilization },
      cell: ({ row }) => (row.original.utilization == null ? '-' : `${row.original.utilization}%`),
    },
    {
      id: 'status',
      header: f.status,
      cell: ({ row }) => <EnumTag value={row.original.status} map={stateMap} />,
    },
  ]

  return (
    <PageContainer title={t('worktime.listTitle')} description={t('worktime.listDescription')}>
      <SearchForm
        fields={[
          { name: 'keyword', label: t('worktime.keyword') },
          { name: 'month', label: f.month, type: 'select', options: monthChoices(month) },
          { name: 'deptId', label: f.dept, type: 'combobox', options: deptOptions(depts ?? []) },
          { name: 'status', label: f.status, type: 'select', options: mapToOptions(stateMap) },
        ]}
        values={{ keyword, month, deptId, status }}
        onSearch={(v) => setSearch({ ...(v as Partial<WorktimeSearch>), page: undefined })}
      />
      <DataTable
        key={`${month}|${deptId ?? ''}|${status ?? ''}|${keyword ?? ''}|${page}|${pageSize}`}
        columns={columns}
        data={data?.list ?? EMPTY}
        rowKey="employeeId"
        loading={isFetching}
        selectable
        onSelectionChange={setSelected}
        toolbar={
          <ConfirmButton
            size="sm"
            variant="outline"
            title={t('worktime.remind.title', { month })}
            description={t('worktime.remind.description')}
            onConfirm={async () => {
              const { count } = await remind.mutateAsync({
                month,
                deptId: selected.length ? null : (deptId ?? null),
                employeeIds: selected.length ? selected.map((r) => r.employeeId) : null,
              })
              if (count > 0) toast.success(t('worktime.remind.done', { count }))
              else toast.info(t('worktime.remind.none'))
            }}
          >
            <BellIcon />
            {selected.length
              ? t('worktime.remind.selected', { count: selected.length })
              : t('worktime.remind.button')}
          </ConfirmButton>
        }
        total={data?.total ?? 0}
        pagination={{ page, pageSize }}
        onPaginationChange={(p) => setSearch({ page: p.page, pageSize: p.pageSize })}
      />
    </PageContainer>
  )
}
