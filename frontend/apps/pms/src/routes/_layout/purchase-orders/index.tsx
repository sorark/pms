import { createFileRoute, Link } from '@tanstack/react-router'
import type { SortingState } from '@tanstack/react-table'
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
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
  StatusTag,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { useAiCondition } from '@/components/ai-condition'
import { DeliveryState } from '@/components/delivery/deliveries'
import { useOrderLabels } from '@/components/order/use-order-labels'
import { usePurchaseLabels } from '@/components/purchase/use-purchase-labels'
import { employeeRemoteOptions } from '@/services/employees'
import { useDepts } from '@/services/organization'
import { supplierRemoteOptions } from '@/services/partners'
import { projectRemoteOptions } from '@/services/projects'
import { purchaseHooks } from '@/services/purchase-orders'
import { deptOptions } from '@/types/dept'
import { CONTRACT_TYPES } from '@/types/order'
import { partnerLabel } from '@/types/partner'
import { APPROVED_PURCHASE, PURCHASE_STATUSES, type Purchase } from '@/types/purchase'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  partnerId: z.string().optional().catch(undefined),
  projectId: z.string().optional().catch(undefined),
  status: z.enum(PURCHASE_STATUSES).optional().catch(undefined),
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
type PurchaseSearch = z.infer<typeof searchSchema>

/** 给 AI 筛选的提示（只发给 AI，不显示）：「発注」是这类数据的名称，状态只在问题点名时设定 */
const AI_SEARCH_HINT =
  'These are purchase orders placed with suppliers and freelancers. Words like 発注 / 发注 / purchase order in the question just name the records; set the status filter only when the question clearly names a status (draft, ordered, completed, cancelled), and set the person in charge, supplier or related sales order number through the keyword.'

export const Route = createFileRoute('/_layout/purchase-orders/')({
  validateSearch: (search: Record<string, unknown>): PurchaseSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('purchase:view'),
  component: PurchaseOrdersPage,
})

const EMPTY: Purchase[] = []

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = (sort ?? 'number.desc').split('.')
  return [{ id, desc: dir === 'desc' }]
}

/** 発注一览。新建、详细、编辑为独立页面 */
function PurchaseOrdersPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 10, sort, aiLabel, ...filters } = search
  const aiCondition = useAiCondition('purchase_orders')

  const { data, isFetching } = purchaseHooks.useList({ page, pageSize, sort, ...filters })
  const remove = purchaseHooks.useRemove()
  const { data: depts = [] } = useDepts()
  const { typeMap, periodLabel } = useOrderLabels()
  const { f, statusMap } = usePurchaseLabels()

  const setSearch = (patch: Partial<PurchaseSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<Purchase>[] = [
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
        <Link to="/purchase-orders/$id" params={{ id: row.original.id }} className="group block">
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
      id: 'salesOrder',
      meta: { title: f.salesOrder, mobile: 'hidden' },
      header: f.salesOrder,
      cell: ({ row }) =>
        row.original.salesOrder && row.original.salesOrderId ? (
          <Link
            to="/orders/$id"
            params={{ id: row.original.salesOrderId }}
            className="whitespace-nowrap text-primary hover:underline"
          >
            {row.original.salesOrder.code}
          </Link>
        ) : (
          '-'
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
      cell: ({ row }) => {
        const o = row.original
        return (
          <span className="inline-flex flex-wrap items-center gap-1">
            <EnumTag value={o.status} map={statusMap} />
            {o.approval && (
              <StatusTag color={o.approval.status === 'returned' ? 'error' : 'warning'}>
                {t(`purchase.approvalStates.${o.approval.status as 'pending' | 'returned'}`)}
              </StatusTag>
            )}
            {o.paymentWarning === 'over_60' && (
              <StatusTag color="warning">{t('purchase.over60Tag')}</StatusTag>
            )}
          </span>
        )
      },
    },
    {
      id: 'delivery',
      meta: { title: f.deliveryStatus, mobile: 'hidden' },
      header: f.deliveryStatus,
      cell: ({ row }) => (
        <DeliveryState
          sendable={APPROVED_PURCHASE.includes(row.original.status)}
          deliveredOn={row.original.deliveredOn}
        />
      ),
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
      meta: { width: 100, mobile: 'actions', permission: 'purchase:edit' },
      // 承認待ち・取消は変更できない、申請中は削除できない（取り下げてから）
      cell: ({ row }) => (
        <div className="flex gap-1">
          {row.original.status !== 'cancelled' && row.original.approval?.status !== 'pending' && (
            <Button asChild variant="ghost" size="icon-sm">
              <Link
                to="/purchase-orders/$id/edit"
                params={{ id: row.original.id }}
                aria-label={t('common.edit')}
              >
                <PencilIcon />
              </Link>
            </Button>
          )}
          <ConfirmButton
            disabled={!!row.original.approval}
            variant="ghost"
            size="icon-sm"
            aria-label={t('common.delete')}
            danger
            title={t('purchase.deleteConfirm', { name: row.original.title })}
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
      title={t('purchase.title')}
      description={t('purchase.description')}
      extra={
        <Access permission="purchase:edit">
          <Button asChild>
            <Link to="/purchase-orders/new">
              <PlusIcon />
              {t('purchase.create')}
            </Link>
          </Button>
        </Access>
      }
    >
      <SearchForm
        aiSearch={{
          context: `${t('purchase.title')}. ${AI_SEARCH_HINT}`,
          placeholder: t('purchase.aiSearchPlaceholder'),
          expression: aiCondition,
        }}
        fields={[
          {
            name: 'keyword',
            label: t('purchase.keyword'),
            placeholder: t('purchase.keywordPlaceholder'),
          },
          { name: 'status', label: f.status, type: 'select', options: mapToOptions(statusMap) },
          {
            name: 'contractType',
            label: f.contractType,
            type: 'select',
            options: mapToOptions(typeMap),
          },
          { name: 'partnerId', label: f.partner, type: 'combobox', remote: supplierRemoteOptions },
          { name: 'projectId', label: f.project, type: 'combobox', remote: projectRemoteOptions },
          { name: 'deptId', label: f.dept, type: 'combobox', options: deptOptions(depts) },
          { name: 'ownerId', label: f.owner, type: 'combobox', remote: employeeRemoteOptions },
          { name: 'from', label: t('order.periodFrom'), type: 'date' },
          { name: 'to', label: t('order.periodTo'), type: 'date' },
        ]}
        values={{ ...filters, aiLabel }}
        onSearch={(v) => setSearch({ ...(v as Partial<PurchaseSearch>), page: undefined })}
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
