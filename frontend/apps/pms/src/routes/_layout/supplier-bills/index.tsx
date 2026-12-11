import { createFileRoute, Link } from '@tanstack/react-router'
import type { SortingState } from '@tanstack/react-table'
import { FilePlus2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  Access,
  Amount,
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
import { monthOptions } from '@/components/invoice/form-values'
import { useSupplierBillLabels } from '@/components/supplier-bill/use-supplier-bill-labels'
import { supplierRemoteOptions } from '@/services/partners'
import { supplierBillHooks } from '@/services/supplier-bills'
import { MONTH_PATTERN } from '@/types/invoice'
import { partnerLabel } from '@/types/partner'
import {
  BILL_PAYMENT_FILTERS,
  SUPPLIER_BILL_STATUSES,
  type SupplierBill,
} from '@/types/supplier-bill'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  month: z.string().regex(MONTH_PATTERN).optional().catch(undefined),
  partnerId: z.string().optional().catch(undefined),
  status: z.enum(SUPPLIER_BILL_STATUSES).optional().catch(undefined),
  paymentStatus: z.enum(BILL_PAYMENT_FILTERS).optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
type SupplierBillSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/supplier-bills/')({
  validateSearch: (search: Record<string, unknown>): SupplierBillSearch =>
    searchSchema.parse(search),
  beforeLoad: requirePermission('purchase:view'),
  component: SupplierBillsPage,
})

const EMPTY: SupplierBill[] = []

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = (sort ?? 'billingMonth.desc').split('.')
  return [{ id, desc: dir === 'desc' }]
}

/** 仕入一览。登録は発注から（候補画面・発注詳細）、详细・编辑为独立页面 */
function SupplierBillsPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 10, sort, ...filters } = search
  const { data, isFetching } = supplierBillHooks.useList({ page, pageSize, sort, ...filters })
  const { f, statusMap, paymentStatusMap } = useSupplierBillLabels()

  const setSearch = (patch: Partial<SupplierBillSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<SupplierBill>[] = [
    {
      accessorKey: 'number',
      meta: { title: f.number, width: 120, mobile: 'hidden' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.number} />,
    },
    {
      id: 'purchaseOrder',
      meta: { title: f.purchaseOrder, mobile: 'title' },
      header: f.purchaseOrder,
      cell: ({ row }) => (
        <Link to="/supplier-bills/$id" params={{ id: row.original.id }} className="group block">
          <span className="font-medium text-primary group-hover:underline">
            {row.original.purchaseOrder?.name ?? row.original.number}
          </span>
          <span className="block text-xs text-muted-foreground">
            {partnerLabel(row.original.partner)}
          </span>
        </Link>
      ),
    },
    {
      accessorKey: 'billingMonth',
      meta: { title: f.billingMonth },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.billingMonth} />,
    },
    {
      accessorKey: 'dueDate',
      meta: { title: f.dueDate, mobile: 'hidden' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.dueDate} />,
    },
    {
      accessorKey: 'total',
      meta: { title: f.total, align: 'right' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.total} />,
      cell: ({ row }) => <Amount value={row.original.total} currency={row.original.currency} />,
    },
    {
      accessorKey: 'status',
      meta: { title: f.status },
      header: f.status,
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.status} map={statusMap} />,
    },
    {
      id: 'paymentStatus',
      meta: { title: f.paymentStatus },
      header: f.paymentStatus,
      cell: ({ row }) =>
        row.original.paymentStatus ? (
          <EnumTag value={row.original.paymentStatus} map={paymentStatusMap} />
        ) : (
          '-'
        ),
    },
    {
      id: 'dept',
      meta: { title: f.dept, mobile: 'hidden' },
      header: f.dept,
      cell: ({ row }) => row.original.dept?.name ?? '-',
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
  ]

  return (
    <PageContainer
      title={t('supplierBill.title')}
      description={t('supplierBill.description')}
      extra={
        <Access permission="purchase:edit">
          <Button asChild>
            <Link to="/supplier-bills/generate">
              <FilePlus2Icon />
              {t('supplierBill.createFromPurchase')}
            </Link>
          </Button>
        </Access>
      }
    >
      <SearchForm
        fields={[
          {
            name: 'keyword',
            label: t('supplierBill.keyword'),
            placeholder: t('supplierBill.keywordPlaceholder'),
          },
          {
            name: 'month',
            label: f.billingMonth,
            type: 'select',
            options: monthOptions(filters.month),
          },
          { name: 'status', label: f.status, type: 'select', options: mapToOptions(statusMap) },
          {
            name: 'paymentStatus',
            label: f.paymentStatus,
            type: 'select',
            options: [
              { value: 'open', label: t('supplierBill.paymentOpen') },
              ...mapToOptions(paymentStatusMap),
            ],
          },
          { name: 'partnerId', label: f.partner, type: 'combobox', remote: supplierRemoteOptions },
        ]}
        values={filters}
        onSearch={(v) => setSearch({ ...(v as Partial<SupplierBillSearch>), page: undefined })}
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
