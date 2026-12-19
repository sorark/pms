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
  PageContainer,
  SearchForm,
  StatusTag,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { customerRemoteOptions } from '@/services/partners'
import { paymentHooks, useRefreshInvoices } from '@/services/payments'
import type { Payment } from '@/types/payment'
import { partnerLabel } from '@/types/partner'
import { ReceivableTabs } from '@/components/finance-tabs'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  partnerId: z.string().optional().catch(undefined),
  from: z.string().optional().catch(undefined),
  to: z.string().optional().catch(undefined),
  unallocated: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((v) => v === 'true')])
    .optional()
    .catch(undefined),
  /** AI 条件（AI 筛选生成的 SQL 条件式与其说明） */
  aiWhere: z.string().optional().catch(undefined),
  aiLabel: z.string().optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
type PaymentSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/payments/')({
  validateSearch: (search: Record<string, unknown>): PaymentSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('invoice:view'),
  component: PaymentsPage,
})

const EMPTY: Payment[] = []

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = (sort ?? 'paymentDate.desc').split('.')
  return [{ id, desc: dir === 'desc' }]
}

/** 入金一覧。登録・編集は独立页面（/payments/new、/payments/$id） */
function PaymentsPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 10, sort, aiLabel, ...filters } = search
  const aiCondition = useAiCondition('payments')

  const { data, isFetching } = paymentHooks.useList({ page, pageSize, sort, ...filters })
  const remove = paymentHooks.useRemove()
  const refreshInvoices = useRefreshInvoices()
  const f = (
    k:
      | 'partner'
      | 'paymentDate'
      | 'amount'
      | 'method'
      | 'allocatedAmount'
      | 'unallocatedAmount'
      | 'invoices',
  ) => t(`payment.fields.${k}`)

  const setSearch = (patch: Partial<PaymentSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<Payment>[] = [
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
      cell: ({ row }) => <Amount value={row.original.amount} currency={row.original.currency} />,
    },
    {
      id: 'unallocated',
      meta: { title: f('unallocatedAmount'), align: 'right' },
      header: f('unallocatedAmount'),
      cell: ({ row }) =>
        /^0+(\.0+)?$/.test(row.original.unallocatedAmount) ? (
          <span className="text-muted-foreground">-</span>
        ) : (
          <StatusTag color="warning">
            <Amount value={row.original.unallocatedAmount} currency={row.original.currency} />
          </StatusTag>
        ),
    },
    {
      id: 'invoices',
      meta: { title: f('invoices') },
      header: f('invoices'),
      cell: ({ row }) => (
        <ul className="space-y-0.5 text-sm">
          {row.original.allocations.map((a) => (
            <li key={a.invoiceId}>
              <Link
                to="/invoices/$id"
                params={{ id: a.invoiceId }}
                className="text-primary hover:underline"
              >
                {a.invoiceNumber}
              </Link>{' '}
              <Amount value={a.amount} currency={row.original.currency} />
              {!/^0+(\.0+)?$/.test(a.fee) && (
                <span className="text-xs text-muted-foreground">
                  {' '}
                  （{t('payment.allocation.fee')}{' '}
                  <Amount value={a.fee} currency={row.original.currency} />）
                </span>
              )}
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
      meta: { width: 100, mobile: 'actions', permission: 'payment:edit' },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button asChild variant="ghost" size="icon-sm">
            <Link to="/payments/$id" params={{ id: row.original.id }} aria-label={t('common.edit')}>
              <PencilIcon />
            </Link>
          </Button>
          <ConfirmButton
            variant="ghost"
            size="icon-sm"
            aria-label={t('common.delete')}
            danger
            title={t('payment.deleteConfirm', {
              date: row.original.paymentDate,
              name: partnerLabel(row.original.partner),
            })}
            onConfirm={async () => {
              await remove.mutateAsync(row.original)
              await refreshInvoices()
            }}
          >
            <Trash2Icon className="text-destructive" />
          </ConfirmButton>
        </div>
      ),
    },
  ]

  return (
    <PageContainer
      tabs={<ReceivableTabs />}
      title={t('payment.title')}
      description={t('payment.description')}
      extra={
        <Access permission="payment:edit">
          <Button asChild>
            <Link to="/payments/new">
              <PlusIcon />
              {t('payment.create')}
            </Link>
          </Button>
        </Access>
      }
    >
      <SearchForm
        aiSearch={{
          context: t('payment.title'),
          placeholder: t('payment.aiSearchPlaceholder'),
          expression: aiCondition,
        }}
        fields={[
          {
            name: 'keyword',
            label: t('payment.keyword'),
            placeholder: t('payment.keywordPlaceholder'),
          },
          {
            name: 'partnerId',
            label: f('partner'),
            type: 'combobox',
            remote: customerRemoteOptions,
          },
          { name: 'from', label: t('payment.from'), type: 'date' },
          { name: 'to', label: t('payment.to'), type: 'date' },
          {
            name: 'unallocated',
            label: t('payment.unallocated'),
            type: 'select',
            options: [{ value: 'true', label: t('payment.unallocatedOnly') }],
          },
        ]}
        values={{ ...filters, aiLabel, unallocated: filters.unallocated ? 'true' : undefined }}
        onSearch={(v) => {
          const { unallocated, ...rest } = v as Pick<
            PaymentSearch,
            'keyword' | 'partnerId' | 'from' | 'to'
          > & { unallocated?: string }
          setSearch({ ...rest, unallocated: unallocated === 'true' || undefined, page: undefined })
        }}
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
