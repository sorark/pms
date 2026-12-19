import { useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import type { SortingState } from '@tanstack/react-table'
import { FileDownIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { requirePermission, useAccess } from '@sorark/raku/core'
import {
  Access,
  Amount,
  ConfirmButton,
  DataTable,
  DataTableColumnHeader,
  PageContainer,
  SearchForm,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { supplierRemoteOptions } from '@/services/partners'
import { downloadZengin, supplierPaymentHooks, useRefreshBills } from '@/services/supplier-payments'
import { partnerLabel } from '@/types/partner'
import { PAYMENT_METHODS } from '@/types/payment'
import { MAX_ZENGIN, type SupplierPayment } from '@/types/supplier-payment'
import { PayableTabs } from '@/components/finance-tabs'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  partnerId: z.string().optional().catch(undefined),
  from: z.string().optional().catch(undefined),
  to: z.string().optional().catch(undefined),
  method: z.enum(PAYMENT_METHODS).optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
type SupplierPaymentSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/supplier-payments/')({
  validateSearch: (search: Record<string, unknown>): SupplierPaymentSearch =>
    searchSchema.parse(search),
  beforeLoad: requirePermission('payable:view'),
  component: SupplierPaymentsPage,
})

const EMPTY: SupplierPayment[] = []
const isZero = (v: string) => /^0+(\.0+)?$/.test(v)

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = (sort ?? 'paymentDate.desc').split('.')
  return [{ id, desc: dir === 'desc' }]
}

/** 支払一覧（協力会社への支払）。選んだ振込の支払から全銀データを作成する */
function SupplierPaymentsPage() {
  const { t } = useTranslation()
  const can = useAccess()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 10, sort, ...filters } = search
  const [selected, setSelected] = useState<SupplierPayment[]>([])
  const [downloading, setDownloading] = useState(false)

  const { data, isFetching } = supplierPaymentHooks.useList({ page, pageSize, sort, ...filters })
  const remove = supplierPaymentHooks.useRemove()
  const refresh = useRefreshBills()
  const f = (k: 'partner' | 'paymentDate' | 'amount' | 'fee' | 'method' | 'bills' | 'note') =>
    t(`supplierPayment.fields.${k}`)
  const zengin = can('payable:edit') && can('partner:bank')

  const setSearch = (patch: Partial<SupplierPaymentSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<SupplierPayment>[] = [
    {
      accessorKey: 'paymentDate',
      meta: { title: f('paymentDate'), width: 120 },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f('paymentDate')} />,
    },
    {
      id: 'partner',
      meta: { title: f('partner'), mobile: 'title' },
      header: f('partner'),
      cell: ({ row }) => (
        <span>
          {partnerLabel(row.original.partner)}
          {row.original.note && (
            <span className="block text-xs text-muted-foreground">{row.original.note}</span>
          )}
        </span>
      ),
    },
    {
      accessorKey: 'amount',
      meta: { title: f('amount'), align: 'right' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f('amount')} />,
      cell: ({ row }) => (
        <span>
          <Amount value={row.original.amount} currency={row.original.currency} />
          {!isZero(row.original.fee) && (
            <span className="block text-xs text-muted-foreground">
              {f('fee')} <Amount value={row.original.fee} currency={row.original.currency} />
            </span>
          )}
        </span>
      ),
    },
    {
      id: 'bills',
      meta: { title: f('bills') },
      header: f('bills'),
      cell: ({ row }) => (
        <ul className="space-y-0.5 text-sm">
          {row.original.allocations.map((a) => (
            <li key={a.billId}>
              <Link
                to="/supplier-bills/$id"
                params={{ id: a.billId }}
                className="text-primary hover:underline"
              >
                {a.billNumber}
              </Link>{' '}
              <span className="text-muted-foreground">
                {a.purchaseOrder?.name}（{a.billingMonth}）
              </span>
            </li>
          ))}
        </ul>
      ),
    },
    {
      accessorKey: 'method',
      meta: { title: f('method'), mobile: 'hidden' },
      header: f('method'),
      enableSorting: false,
      cell: ({ row }) => t(`payment.methods.${row.original.method}`),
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
      meta: { width: 100, mobile: 'actions', permission: 'payable:edit' },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button asChild variant="ghost" size="icon-sm">
            <Link
              to="/supplier-payments/$id"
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
            title={t('supplierPayment.deleteConfirm', {
              date: row.original.paymentDate,
              name: partnerLabel(row.original.partner),
            })}
            onConfirm={async () => {
              await remove.mutateAsync(row.original)
              await refresh()
            }}
          >
            <Trash2Icon className="text-destructive" />
          </ConfirmButton>
        </div>
      ),
    },
  ]

  const download = async () => {
    setDownloading(true)
    try {
      await downloadZengin(selected)
      toast.success(t('supplierPayment.zengin.done', { count: selected.length }))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <PageContainer
      tabs={<PayableTabs />}
      title={t('supplierPayment.title')}
      description={t('supplierPayment.description')}
      extra={
        <Access permission="payable:edit">
          <Button asChild>
            <Link to="/supplier-payments/new">
              <PlusIcon />
              {t('supplierPayment.create')}
            </Link>
          </Button>
        </Access>
      }
    >
      <SearchForm
        fields={[
          {
            name: 'keyword',
            label: t('supplierPayment.keyword'),
            placeholder: t('supplierPayment.keywordPlaceholder'),
          },
          {
            name: 'partnerId',
            label: f('partner'),
            type: 'combobox',
            remote: supplierRemoteOptions,
          },
          { name: 'from', label: t('supplierPayment.from'), type: 'date' },
          { name: 'to', label: t('supplierPayment.to'), type: 'date' },
          {
            name: 'method',
            label: f('method'),
            type: 'select',
            options: PAYMENT_METHODS.map((m) => ({ value: m, label: t(`payment.methods.${m}`) })),
          },
        ]}
        values={filters}
        onSearch={(v) => setSearch({ ...(v as Partial<SupplierPaymentSearch>), page: undefined })}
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
        selectable={zengin}
        onSelectionChange={setSelected}
        toolbar={
          zengin && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={selected.length === 0 || selected.length > MAX_ZENGIN || downloading}
                onClick={download}
              >
                <FileDownIcon />
                {t('supplierPayment.zengin.download', { count: selected.length })}
              </Button>
              <span className="text-xs text-muted-foreground">
                {t('supplierPayment.zengin.hint')}
              </span>
            </div>
          )
        }
      />
    </PageContainer>
  )
}
