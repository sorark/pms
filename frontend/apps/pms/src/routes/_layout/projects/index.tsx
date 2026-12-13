import { createFileRoute, Link } from '@tanstack/react-router'
import type { SortingState } from '@tanstack/react-table'
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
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
import { ProjectFormDialog } from '@/components/project/project-form'
import { useProjectLabels } from '@/components/project/use-project-labels'
import { employeeRemoteOptions } from '@/services/employees'
import { useDepts } from '@/services/organization'
import { customerRemoteOptions } from '@/services/partners'
import { projectHooks } from '@/services/projects'
import { deptOptions } from '@/types/dept'
import { partnerLabel } from '@/types/partner'
import { PROJECT_STATUSES, PROJECT_TYPES, type Project } from '@/types/project'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  type: z.enum(PROJECT_TYPES).optional().catch(undefined),
  status: z.enum(PROJECT_STATUSES).optional().catch(undefined),
  partnerId: z.string().optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  managerId: z.string().optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
type ProjectSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/projects/')({
  validateSearch: (search: Record<string, unknown>): ProjectSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('project:view'),
  component: ProjectsPage,
})

const EMPTY: Project[] = []

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = (sort ?? 'number.desc').split('.')
  return [{ id, desc: dir === 'desc' }]
}

/** プロジェクト一览。新建・编辑は对话框、詳細は /projects/$id */
function ProjectsPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 10, sort, ...filters } = search
  const { data, isFetching } = projectHooks.useList({ page, pageSize, sort, ...filters })
  const remove = projectHooks.useRemove()
  const { data: depts = [] } = useDepts()
  const { f, statusMap, typeMap, periodLabel } = useProjectLabels()
  /** null = 关闭；'new' = 新建 */
  const [editing, setEditing] = useState<Project | 'new' | null>(null)

  const setSearch = (patch: Partial<ProjectSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<Project>[] = [
    {
      accessorKey: 'number',
      meta: { title: f.number, width: 120, mobile: 'hidden' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.number} />,
    },
    {
      accessorKey: 'name',
      meta: { title: f.name, mobile: 'title' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.name} />,
      cell: ({ row }) => (
        <Link to="/projects/$id" params={{ id: row.original.id }} className="group block">
          <span className="font-medium text-primary group-hover:underline">
            {row.original.name}
          </span>
          <span className="block text-xs text-muted-foreground">
            {row.original.partner ? partnerLabel(row.original.partner) : t('project.noPartner')}
          </span>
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
      accessorKey: 'startDate',
      meta: { title: f.period },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.period} />,
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          {periodLabel(row.original.startDate, row.original.endDate)}
        </span>
      ),
    },
    {
      id: 'manager',
      meta: { title: f.manager, mobile: 'hidden' },
      header: f.manager,
      cell: ({ row }) => row.original.manager?.name ?? '-',
    },
    {
      accessorKey: 'orderCount',
      meta: { title: f.orderCount, align: 'right', width: 80 },
      header: f.orderCount,
      enableSorting: false,
    },
    {
      accessorKey: 'status',
      meta: { title: f.status },
      header: f.status,
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.status} map={statusMap} />,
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
      meta: { width: 100, mobile: 'actions', permission: 'project:edit' },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('common.edit')}
            onClick={() => setEditing(row.original)}
          >
            <PencilIcon />
          </Button>
          <ConfirmButton
            variant="ghost"
            size="icon-sm"
            aria-label={t('common.delete')}
            danger
            title={t('project.deleteConfirm', { name: row.original.name })}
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
      title={t('project.title')}
      description={t('project.description')}
      extra={
        <Access permission="project:edit">
          <Button onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('project.create')}
          </Button>
        </Access>
      }
    >
      <SearchForm
        fields={[
          {
            name: 'keyword',
            label: t('project.keyword'),
            placeholder: t('project.keywordPlaceholder'),
          },
          { name: 'status', label: f.status, type: 'select', options: mapToOptions(statusMap) },
          { name: 'type', label: f.type, type: 'select', options: mapToOptions(typeMap) },
          { name: 'partnerId', label: f.partner, type: 'combobox', remote: customerRemoteOptions },
          { name: 'deptId', label: f.dept, type: 'combobox', options: deptOptions(depts) },
          {
            name: 'managerId',
            label: f.manager,
            type: 'combobox',
            remote: employeeRemoteOptions,
          },
        ]}
        values={filters}
        onSearch={(v) => setSearch({ ...(v as Partial<ProjectSearch>), page: undefined })}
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

      <ProjectFormDialog
        open={editing !== null}
        project={editing && editing !== 'new' ? editing : undefined}
        onOpenChange={(o) => !o && setEditing(null)}
        onSaved={(p) =>
          editing === 'new' && navigate({ to: '/projects/$id', params: { id: p.id } })
        }
      />
    </PageContainer>
  )
}
