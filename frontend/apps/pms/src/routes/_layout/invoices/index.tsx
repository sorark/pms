import { AiReportButton } from '@sorark/raku/system'
import { createFileRoute, Link } from '@tanstack/react-router'
import type { SortingState } from '@tanstack/react-table'
import { FilePlus2Icon, PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAiCondition } from '@/components/ai-condition'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  Access,
  Amount,
  DataTable,
  DataTableColumnHeader,
  mapToOptions,
  ModalForm,
  PageContainer,
  SearchForm,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { DeliveryState } from '@/components/delivery/deliveries'
import { monthOptions } from '@/components/invoice/form-values'
import { InvoiceStatusTag } from '@/components/invoice/invoice-status'
import { PaymentState } from '@/components/invoice/payment-state'
import { useInvoiceLabels } from '@/components/invoice/use-invoice-labels'
import { invoiceHooks } from '@/services/invoices'
import { customerRemoteOptions } from '@/services/partners'
import { INVOICE_STATUSES, MONTH_PATTERN, PAYMENT_FILTERS, type Invoice } from '@/types/invoice'
import { zodMsg } from '@sorark/raku/i18n'
import { partnerLabel } from '@/types/partner'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  month: z.string().regex(MONTH_PATTERN).optional().catch(undefined),
  partnerId: z.string().optional().catch(undefined),
  status: z.enum(INVOICE_STATUSES).optional().catch(undefined),
  payment: z.enum(PAYMENT_FILTERS).optional().catch(undefined),
  /** AI 条件（AI 筛选生成的 SQL 条件式与其说明） */
  aiWhere: z.string().optional().catch(undefined),
  aiLabel: z.string().optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
type InvoiceSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/invoices/')({
  validateSearch: (search: Record<string, unknown>): InvoiceSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('invoice:view'),
  component: InvoicesPage,
})

const EMPTY: Invoice[] = []

const toSorting = (sort?: string): SortingState => {
  const [id, dir] = (sort ?? 'billingMonth.desc').split('.')
  return [{ id, desc: dir === 'desc' }]
}

const choosePartnerSchema = z.object({
  partnerId: z.string().min(1, zodMsg('validation.required')),
})

/** 請求一览。新建、详细、编辑为独立页面 */
function InvoicesPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 10, sort, aiLabel, ...filters } = search
  const aiCondition = useAiCondition('invoices')
  const [choosing, setChoosing] = useState(false)

  const { data, isFetching } = invoiceHooks.useList({ page, pageSize, sort, ...filters })
  const { f, statusMap, paymentFilterOptions } = useInvoiceLabels()

  const setSearch = (patch: Partial<InvoiceSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  const columns: DataTableColumnDef<Invoice>[] = [
    {
      accessorKey: 'number',
      meta: { title: f.number, width: 120, mobile: 'hidden' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f.number} />,
      cell: ({ row }) => row.original.number ?? <span className="text-muted-foreground">-</span>,
    },
    {
      accessorKey: 'title',
      meta: { title: f.title, mobile: 'title' },
      header: f.title,
      enableSorting: false,
      cell: ({ row }) => (
        <Link to="/invoices/$id" params={{ id: row.original.id }} className="group block">
          <span className="font-medium text-primary group-hover:underline">
            {row.original.title}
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
      cell: ({ row }) => <InvoiceStatusTag invoice={row.original} />,
    },
    {
      id: 'delivery',
      meta: { title: f.deliveryStatus },
      header: f.deliveryStatus,
      cell: ({ row }) => (
        <DeliveryState
          sendable={row.original.status === 'issued'}
          deliveredOn={row.original.deliveredOn}
        />
      ),
    },
    {
      id: 'payment',
      meta: { title: f.paymentStatus },
      header: f.paymentStatus,
      cell: ({ row }) => <PaymentState invoice={row.original} />,
    },
    {
      id: 'balance',
      meta: { title: f.balance, align: 'right', mobile: 'hidden' },
      header: f.balance,
      enableSorting: false,
      cell: ({ row }) =>
        row.original.paymentStatus ? (
          <Amount value={row.original.balance} currency={row.original.currency} />
        ) : (
          '-'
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
  ]

  return (
    <PageContainer
      title={t('invoice.title')}
      description={t('invoice.description')}
      extra={
        <>
          {/* AI 报告草稿：数字由后台计算，作为后台任务生成（对象月为筛选中的请求月，没有时为上个月） */}
          <AiReportButton report="pms.monthly" params={{ month: search.month }}>
            {t('aiReport.monthly')}
          </AiReportButton>
          <Access permission="invoice:edit">
            <Button variant="outline" onClick={() => setChoosing(true)}>
              <PlusIcon />
              {t('invoice.create')}
            </Button>
            <Button asChild>
              <Link to="/invoices/generate">
                <FilePlus2Icon />
                {t('invoice.createFromOrders')}
              </Link>
            </Button>
          </Access>
        </>
      }
    >
      <SearchForm
        aiSearch={{
          context: t('invoice.title'),
          placeholder: t('invoice.aiSearchPlaceholder'),
          expression: aiCondition,
        }}
        fields={[
          {
            name: 'keyword',
            label: t('invoice.keyword'),
            placeholder: t('invoice.keywordPlaceholder'),
          },
          {
            name: 'month',
            label: f.billingMonth,
            type: 'select',
            options: monthOptions(filters.month),
          },
          { name: 'status', label: f.status, type: 'select', options: mapToOptions(statusMap) },
          {
            name: 'payment',
            label: f.paymentStatus,
            type: 'select',
            options: paymentFilterOptions,
          },
          { name: 'partnerId', label: f.partner, type: 'combobox', remote: customerRemoteOptions },
        ]}
        values={{ ...filters, aiLabel }}
        onSearch={(v) => setSearch({ ...(v as Partial<InvoiceSearch>), page: undefined })}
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

      <ModalForm
        open={choosing}
        onOpenChange={setChoosing}
        title={t('invoice.choosePartner.title')}
        description={t('invoice.choosePartner.description')}
        schema={choosePartnerSchema}
        defaultValues={{ partnerId: '' }}
        submitText={t('invoice.choosePartner.next')}
        fields={[
          { name: 'partnerId', label: f.partner, type: 'combobox', remote: customerRemoteOptions },
        ]}
        onSubmit={async ({ partnerId }) => {
          await navigate({ to: '/invoices/new', search: { partnerId } })
        }}
      />
    </PageContainer>
  )
}
