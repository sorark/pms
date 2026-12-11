import { AiReportButton } from '@sorark/raku/system'
import { createFileRoute, Link } from '@tanstack/react-router'
import type { SortingState } from '@tanstack/react-table'
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAiCondition } from '@/components/ai-condition'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  Access,
  ConfirmButton,
  DataTable,
  DataTableColumnHeader,
  EnumTag,
  mapToOptions,
  PageContainer,
  SearchForm,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { useEmployeeLabels } from '@/components/employee/use-employee-labels'
import { employeeHooks } from '@/services/employees'
import { deptOptions } from '@/types/dept'
import { EMPLOYEE_STATUSES, EMPLOYEE_TYPES, type Employee } from '@/types/employee'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  type: z.enum(EMPLOYEE_TYPES).optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  positionId: z.string().optional().catch(undefined),
  status: z.enum(EMPLOYEE_STATUSES).optional().catch(undefined),
  /** AI 条件（AI 筛选生成的 SQL 条件式与其说明） */
  aiWhere: z.string().optional().catch(undefined),
  aiLabel: z.string().optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
type EmployeeSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/employees/')({
  validateSearch: (search: Record<string, unknown>): EmployeeSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('employee:view'),
  component: EmployeesPage,
})

const EMPTY: Employee[] = []

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = (sort ?? 'code.asc').split('.')
  return [{ id, desc: dir === 'desc' }]
}

/** 社員一览。新建、详细、编辑为独立页面（/employees/new、/employees/$id、/employees/$id/edit） */
function EmployeesPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const {
    page = 1,
    pageSize = 10,
    sort,
    keyword,
    type,
    deptId,
    positionId,
    status,
    aiWhere,
    aiLabel,
  } = search
  const aiCondition = useAiCondition('employees')

  const { data, isFetching } = employeeHooks.useList({
    page,
    pageSize,
    sort,
    keyword,
    type,
    deptId,
    positionId,
    status,
    aiWhere,
  })
  const remove = employeeHooks.useRemove()
  const { f, typeMap, statusMap, depts, deptName, positionName, positionOptions } =
    useEmployeeLabels()

  const setSearch = (patch: Partial<EmployeeSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<Employee>[] = [
    {
      accessorKey: 'code',
      meta: { title: f.code, width: 110 },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.code} />,
    },
    {
      accessorKey: 'name',
      meta: { title: f.name, mobile: 'title' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.name} />,
      cell: ({ row }) => (
        <Link to="/employees/$id" params={{ id: row.original.id }} className="group block">
          {/* 链接色 + 悬停下划线：点击进入详细页面 */}
          <span className="font-medium text-primary group-hover:underline">
            {row.original.name}
          </span>
          <span className="block text-xs text-muted-foreground">{row.original.nameKana}</span>
        </Link>
      ),
    },
    {
      accessorKey: 'type',
      meta: { title: f.type },
      header: f.type,
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.type} map={typeMap} />,
    },
    {
      id: 'dept',
      meta: { title: f.dept },
      header: f.dept,
      cell: ({ row }) => deptName(row.original.deptId) ?? '-',
    },
    {
      id: 'position',
      meta: { title: f.position, mobile: 'hidden' },
      header: f.position,
      cell: ({ row }) => positionName(row.original.positionId) ?? '-',
    },
    {
      accessorKey: 'hireDate',
      meta: { title: f.hireDate, mobile: 'hidden' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.hireDate} />,
    },
    {
      accessorKey: 'status',
      meta: { title: f.status },
      header: f.status,
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.status} map={statusMap} />,
    },
    {
      accessorKey: 'username',
      meta: { title: f.user, mobile: 'hidden' },
      header: f.user,
      enableSorting: false,
      cell: ({ row }) => row.original.username ?? '-',
    },
    {
      accessorKey: 'updatedAt',
      meta: { title: t('common.lastUpdated'), mobile: 'hidden' },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('common.lastUpdated')} />
      ),
      cell: ({ row }) => (
        <UpdatedInfo at={row.original.updatedAt} by={row.original.updatedByName} />
      ),
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableHiding: false,
      meta: { width: 100, mobile: 'actions', permission: 'employee:edit' },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button asChild variant="ghost" size="icon-sm">
            <Link
              to="/employees/$id/edit"
              params={{ id: row.original.id }}
              aria-label={t('common.edit')}
            >
              <PencilIcon />
            </Link>
          </Button>
          <ConfirmButton
            variant="ghost"
            size="icon-sm"
            aria-label={t('common.delete')}
            danger
            title={t('employee.deleteConfirm', { name: row.original.name })}
            onConfirm={() => remove.mutateAsync(row.original)}
          >
            <Trash2Icon className="text-destructive" />
          </ConfirmButton>
        </div>
      ),
    },
  ]

  return (
    <PageContainer
      title={t('employee.title')}
      description={t('employee.description')}
      extra={
        <>
          <AiReportButton report="pms.staffing">{t('aiReport.staffing')}</AiReportButton>
          <Access permission="employee:edit">
            <Button asChild>
              {/* 按部署筛选中时，新建的社員默认属于该部署 */}
              <Link to="/employees/new" search={{ deptId }}>
                <PlusIcon />
                {t('employee.create')}
              </Link>
            </Button>
          </Access>
        </>
      }
    >
      <SearchForm
        aiSearch={{
          context: t('employee.title'),
          placeholder: t('employee.aiSearchPlaceholder'),
          expression: aiCondition,
        }}
        fields={[
          {
            name: 'keyword',
            label: t('employee.keyword'),
            placeholder: t('employee.keywordPlaceholder'),
          },
          { name: 'type', label: f.type, type: 'select', options: mapToOptions(typeMap) },
          { name: 'deptId', label: f.dept, type: 'combobox', options: deptOptions(depts) },
          { name: 'positionId', label: f.position, type: 'select', options: positionOptions },
          { name: 'status', label: f.status, type: 'select', options: mapToOptions(statusMap) },
        ]}
        values={{ keyword, type, deptId, positionId, status, aiWhere, aiLabel }}
        onSearch={(v) => setSearch({ ...(v as Partial<EmployeeSearch>), page: undefined })}
      />

      <DataTable
        columns={columns}
        data={data?.list ?? EMPTY}
        loading={isFetching}
        total={data?.total ?? 0}
        pagination={{ page, pageSize }}
        onPaginationChange={(p) => setSearch({ page: p.page, pageSize: p.pageSize })}
        sorting={toSorting(sort)}
        onSortingChange={(s) =>
          setSearch({
            sort: s[0] ? `${s[0].id}.${s[0].desc ? 'desc' : 'asc'}` : undefined,
            page: undefined,
          })
        }
      />
    </PageContainer>
  )
}
