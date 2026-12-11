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
import { usePartnerLabels } from '@/components/partner/use-partner-labels'
import { employeeRemoteOptions } from '@/services/employees'
import { partnerHooks } from '@/services/partners'
import { PARTNER_STATUSES, PARTNER_TYPES, type Partner } from '@/types/partner'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  type: z.enum(PARTNER_TYPES).optional().catch(undefined),
  status: z.enum(PARTNER_STATUSES).optional().catch(undefined),
  ownerId: z.string().optional().catch(undefined),
  /** AI 条件（AI 筛选生成的 SQL 条件式与其说明） */
  aiWhere: z.string().optional().catch(undefined),
  aiLabel: z.string().optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
type PartnerSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/partners/')({
  validateSearch: (search: Record<string, unknown>): PartnerSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('partner:view'),
  component: PartnersPage,
})

const EMPTY: Partner[] = []

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = (sort ?? 'code.asc').split('.')
  return [{ id, desc: dir === 'desc' }]
}

/** 取引先一览。新建、详细、编辑为独立页面（/partners/new、/partners/$id、/partners/$id/edit） */
function PartnersPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 10, sort, keyword, type, status, ownerId, aiWhere, aiLabel } = search
  const aiCondition = useAiCondition('partners')

  const { data, isFetching } = partnerHooks.useList({
    page,
    pageSize,
    sort,
    keyword,
    type,
    status,
    ownerId,
    aiWhere,
  })
  const remove = partnerHooks.useRemove()
  const { f, statusMap, typeMap, typesOf } = usePartnerLabels()

  const setSearch = (patch: Partial<PartnerSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<Partner>[] = [
    {
      accessorKey: 'code',
      meta: { title: f.code, width: 100 },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.code} />,
    },
    {
      // 名称の列はカナ順で並べる
      accessorKey: 'nameKana',
      meta: { title: f.name, mobile: 'title' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.name} />,
      cell: ({ row }) => (
        <Link to="/partners/$id" params={{ id: row.original.id }} className="group block">
          <span className="font-medium text-primary group-hover:underline">
            {row.original.name}
          </span>
          <span className="block text-xs text-muted-foreground">
            {row.original.shortName ?? row.original.nameKana}
          </span>
        </Link>
      ),
    },
    {
      id: 'type',
      meta: { title: f.type },
      header: f.type,
      cell: ({ row }) => (
        <span className="flex flex-wrap gap-1">
          {typesOf(row.original).map((k) => (
            <EnumTag key={k} value={k} map={typeMap} />
          ))}
        </span>
      ),
    },
    {
      id: 'owner',
      meta: { title: f.owner },
      header: f.owner,
      cell: ({ row }) => row.original.owner?.name ?? '-',
    },
    {
      accessorKey: 'phone',
      meta: { title: f.phone, mobile: 'hidden' },
      header: f.phone,
      enableSorting: false,
      cell: ({ row }) => row.original.phone ?? '-',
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
      meta: { width: 100, mobile: 'actions', permission: 'partner:edit' },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button asChild variant="ghost" size="icon-sm">
            <Link
              to="/partners/$id/edit"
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
            title={t('partner.deleteConfirm', { name: row.original.name })}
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
      title={t('partner.title')}
      description={t('partner.description')}
      extra={
        <Access permission="partner:edit">
          <Button asChild>
            <Link to="/partners/new">
              <PlusIcon />
              {t('partner.create')}
            </Link>
          </Button>
        </Access>
      }
    >
      <SearchForm
        aiSearch={{
          context: t('partner.title'),
          placeholder: t('partner.aiSearchPlaceholder'),
          expression: aiCondition,
        }}
        fields={[
          {
            name: 'keyword',
            label: t('partner.keyword'),
            placeholder: t('partner.keywordPlaceholder'),
          },
          { name: 'type', label: f.type, type: 'select', options: mapToOptions(typeMap) },
          { name: 'status', label: f.status, type: 'select', options: mapToOptions(statusMap) },
          { name: 'ownerId', label: f.owner, type: 'combobox', remote: employeeRemoteOptions },
        ]}
        values={{ keyword, type, status, ownerId, aiWhere, aiLabel }}
        onSearch={(v) => setSearch({ ...(v as Partial<PartnerSearch>), page: undefined })}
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
