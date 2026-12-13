import { createFileRoute, Link } from '@tanstack/react-router'
import type { SortingState } from '@tanstack/react-table'
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAiCondition } from '@/components/ai-condition'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  Access,
  Amount,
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
import { useOrderLabels } from '@/components/order/use-order-labels'
import { employeeRemoteOptions } from '@/services/employees'
import { orderHooks } from '@/services/orders'
import { useDepts } from '@/services/organization'
import { customerRemoteOptions } from '@/services/partners'
import { projectRemoteOptions } from '@/services/projects'
import { deptOptions } from '@/types/dept'
import { CONTRACT_TYPES, ORDER_STATUSES, type Order } from '@/types/order'
import { partnerLabel } from '@/types/partner'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  projectId: z.string().optional().catch(undefined),
  partnerId: z.string().optional().catch(undefined),
  status: z.enum(ORDER_STATUSES).optional().catch(undefined),
  contractType: z.enum(CONTRACT_TYPES).optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  ownerId: z.string().optional().catch(undefined),
  from: z.string().optional().catch(undefined),
  to: z.string().optional().catch(undefined),
  /** AI 条件（AI 筛选生成的 SQL 条件式与其说明） */
  aiWhere: z.string().optional().catch(undefined),
  aiLabel: z.string().optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
type OrderSearch = z.infer<typeof searchSchema>

/**
 * 给 AI 筛选的提示（只发给 AI，不显示）：「受注」既是这类数据的名称，也是一个状态的名称（受注 = ordered），
 * 所以明确说明：只有问题里点名了状态才设定状态
 */
const AI_SEARCH_HINT =
  'These are sales orders. Words like 受注 / 订单 / order in the question just name the records; set the status filter only when the question clearly names a status (prospect, ordered, completed, lost, cancelled), and set the sales person or customer through the keyword.'

export const Route = createFileRoute('/_layout/orders/')({
  validateSearch: (search: Record<string, unknown>): OrderSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('order:view'),
  component: OrdersPage,
})

const EMPTY: Order[] = []

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = (sort ?? 'number.desc').split('.')
  return [{ id, desc: dir === 'desc' }]
}

/** 受注一览。新建、详细、编辑为独立页面（/orders/new、/orders/$id、/orders/$id/edit） */
function OrdersPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 10, sort, aiLabel, ...filters } = search
  const aiCondition = useAiCondition('orders')

  const { data, isFetching } = orderHooks.useList({ page, pageSize, sort, ...filters })
  const remove = orderHooks.useRemove()
  const { data: depts = [] } = useDepts()
  const { f, statusMap, typeMap, periodLabel } = useOrderLabels()

  const setSearch = (patch: Partial<OrderSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<Order>[] = [
    {
      accessorKey: 'number',
      meta: { title: f.number, width: 120, mobile: 'hidden' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.number} />,
    },
    {
      accessorKey: 'title',
      meta: { title: f.title, mobile: 'title' },
      header: f.title,
      enableSorting: false,
      cell: ({ row }) => (
        <Link to="/orders/$id" params={{ id: row.original.id }} className="group block">
          <span className="font-medium text-primary group-hover:underline">
            {row.original.title}
          </span>
          <span className="block text-xs text-muted-foreground">
            {partnerLabel(row.original.partner)}
            {row.original.project && ` · ${row.original.project.name}`}
          </span>
        </Link>
      ),
    },
    {
      accessorKey: 'contractType',
      meta: { title: f.contractType },
      header: f.contractType,
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.contractType} map={typeMap} />,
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
      accessorKey: 'amount',
      meta: { title: f.amount, align: 'right' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.amount} />,
      cell: ({ row }) => <Amount value={row.original.amount} currency={row.original.currency} />,
    },
    {
      id: 'owner',
      meta: { title: f.owner, mobile: 'hidden' },
      header: f.owner,
      cell: ({ row }) => row.original.owner?.name ?? '-',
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
      meta: { width: 100, mobile: 'actions', permission: 'order:edit' },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button asChild variant="ghost" size="icon-sm">
            <Link
              to="/orders/$id/edit"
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
            title={t('order.deleteConfirm', { name: row.original.title })}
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
      title={t('order.title')}
      description={t('order.description')}
      extra={
        <Access permission="order:edit">
          <Button asChild>
            <Link to="/orders/new">
              <PlusIcon />
              {t('order.create')}
            </Link>
          </Button>
        </Access>
      }
    >
      <SearchForm
        aiSearch={{
          context: `${t('order.title')}. ${AI_SEARCH_HINT}`,
          placeholder: t('order.aiSearchPlaceholder'),
          expression: aiCondition,
        }}
        fields={[
          {
            name: 'keyword',
            label: t('order.keyword'),
            placeholder: t('order.keywordPlaceholder'),
          },
          { name: 'status', label: f.status, type: 'select', options: mapToOptions(statusMap) },
          {
            name: 'contractType',
            label: f.contractType,
            type: 'select',
            options: mapToOptions(typeMap),
          },
          { name: 'projectId', label: f.project, type: 'combobox', remote: projectRemoteOptions },
          { name: 'partnerId', label: f.partner, type: 'combobox', remote: customerRemoteOptions },
          { name: 'deptId', label: f.dept, type: 'combobox', options: deptOptions(depts) },
          { name: 'ownerId', label: f.owner, type: 'combobox', remote: employeeRemoteOptions },
          { name: 'from', label: t('order.periodFrom'), type: 'date' },
          { name: 'to', label: t('order.periodTo'), type: 'date' },
        ]}
        values={{ ...filters, aiLabel }}
        onSearch={(v) => setSearch({ ...(v as Partial<OrderSearch>), page: undefined })}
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
