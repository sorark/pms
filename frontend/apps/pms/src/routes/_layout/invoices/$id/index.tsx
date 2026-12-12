import { createFileRoute, Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { FileClockIcon, PencilIcon, PlusIcon, StampIcon, Trash2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { formatDateTime, requirePermission, useAccess } from '@sorark/raku/core'
import {
  Amount,
  ConfirmButton,
  DataTable,
  Descriptions,
  PageContainer,
  SectionTitle,
  UpdatedInfo,
  type DataTableColumnDef,
  type DescriptionItem,
} from '@sorark/raku/pro'
import { ChangeHistory, SYSTEM_PERMISSIONS, type ChangeLabels } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@sorark/raku/ui/tabs'
import { Deliveries } from '@/components/delivery/deliveries'
import { CancelInvoice } from '@/components/invoice/cancel-invoice'
import { InvoiceNotFound } from '@/components/invoice/invoice-not-found'
import { InvoiceStatusTag } from '@/components/invoice/invoice-status'
import { InvoicePdfButton } from '@/components/invoice/invoice-pdf-button'
import { PaymentState } from '@/components/invoice/payment-state'
import { useInvoiceLabels } from '@/components/invoice/use-invoice-labels'
import { ApprovedHours } from '@/components/worktime/order-work-actuals'
import { useOrderLabels } from '@/components/order/use-order-labels'
import { invoiceHooks, useInvoiceActions } from '@/services/invoices'
import type { Invoice, InvoiceLine, InvoiceStatus, TaxCategory } from '@/types/invoice'
import { partnerLabel } from '@/types/partner'

const TABS = ['basic', 'history'] as const

const searchSchema = z.object({
  tab: z.enum(TABS).optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/invoices/$id/')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('invoice:view'),
  component: InvoiceDetailPage,
})

/** 請求番号（下書きは「確定時に採番」） */
const numberOf = (i: Invoice, draft: string) => i.number ?? draft

function InvoiceDetailPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const { tab = 'basic' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: invoice, isPending } = invoiceHooks.useDetail(id)
  const remove = invoiceHooks.useRemove()
  const { requestIssue } = useInvoiceActions()
  const can = useAccess()
  const canViewHistory = can(SYSTEM_PERMISSIONS.auditView)
  const activeTab = tab === 'history' && !canViewHistory ? 'basic' : tab

  if (!invoice) {
    return isPending ? <Skeleton className="h-96" /> : <InvoiceNotFound />
  }
  const i = invoice
  const draft = i.status === 'draft'
  const approval = i.approval
  const basic = (
    <div className="space-y-4">
      <BasicInfo invoice={i} />
      <Lines invoice={i} />
      {i.status !== 'draft' && (
        <Deliveries
          target={{
            resource: 'invoices',
            id: i.id,
            number: i.number,
            sendable: i.status === 'issued',
            permission: 'invoice:issue',
          }}
          description={t('invoice.delivery.description')}
          testId="invoice-deliveries"
        />
      )}
      {i.status !== 'draft' && <Payments invoice={i} />}
      <Other invoice={i} />
    </div>
  )

  return (
    <PageContainer
      title={i.title}
      back="/invoices"
      description={`${numberOf(i, t('invoice.draftNumber'))} · ${partnerLabel(i.partner)}`}
      extra={
        <>
          <InvoicePdfButton invoice={i} />
          {draft && can('invoice:edit') && !approval && (
            <ConfirmButton
              variant="outline"
              danger
              title={t('invoice.deleteConfirm', { name: i.title })}
              onConfirm={async () => {
                await remove.mutateAsync(i)
                await navigate({ to: '/invoices' })
              }}
            >
              <Trash2Icon className="text-destructive" />
              {t('common.delete')}
            </ConfirmButton>
          )}
          {/* 承認待ちは変更できない。差し戻されたら修正して申請画面から再申請 */}
          {draft && can('invoice:edit') && approval?.status !== 'pending' && (
            <Button asChild variant="outline">
              <Link to="/invoices/$id/edit" params={{ id }}>
                <PencilIcon />
                {t('common.edit')}
              </Link>
            </Button>
          )}
          {draft && approval && (
            <Button asChild variant={approval.status === 'returned' ? 'default' : 'outline'}>
              <Link to="/approvals/$id" params={{ id: approval.id }}>
                <FileClockIcon />
                {t(`invoice.approvalStates.${approval.status as 'pending' | 'returned'}`)}
              </Link>
            </Button>
          )}
          {draft && !approval && can('invoice:edit') && (
            <ConfirmButton
              title={t('invoice.requestIssueConfirm', { name: i.title })}
              onConfirm={() => requestIssue.mutateAsync(i)}
            >
              <StampIcon />
              {t('invoice.requestIssue')}
            </ConfirmButton>
          )}
          {i.status === 'issued' && can('invoice:issue') && <CancelInvoice invoice={i} />}
        </>
      }
    >
      {canViewHistory ? (
        <Tabs
          value={activeTab}
          onValueChange={(v) =>
            navigate({
              search: { tab: v === 'basic' ? undefined : (v as 'history') },
              replace: true,
            })
          }
        >
          <TabsList>
            <TabsTrigger value="basic">{t('invoice.tabs.basic')}</TabsTrigger>
            <TabsTrigger value="history">{t('system.audit.history')}</TabsTrigger>
          </TabsList>
          <TabsContent value="basic">{basic}</TabsContent>
          <TabsContent value="history">
            <History invoice={i} />
          </TabsContent>
        </Tabs>
      ) : (
        basic
      )}
    </PageContainer>
  )
}

function SectionCard({
  title,
  description,
  children,
  testId,
}: {
  title: string
  description?: ReactNode
  children: ReactNode
  testId?: string
}) {
  return (
    <Card className="gap-4" data-testid={testId}>
      <CardHeader className="space-y-1.5">
        <SectionTitle as="h2" className="text-base">
          {title}
        </SectionTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function BasicInfo({ invoice: i }: { invoice: Invoice }) {
  const { t } = useTranslation()
  const { f } = useInvoiceLabels()
  const items: DescriptionItem[] = [
    { label: f.number, value: numberOf(i, t('invoice.draftNumber')) },
    { label: f.status, value: <InvoiceStatusTag invoice={i} /> },
    {
      label: f.partner,
      value: i.partner ? (
        <Link
          to="/partners/$id"
          params={{ id: i.partnerId }}
          className="text-primary hover:underline"
        >
          {partnerLabel(i.partner)}
        </Link>
      ) : (
        '-'
      ),
    },
    { label: f.contact, value: i.billTo.contact ?? '-' },
    {
      label: f.order,
      value:
        i.orderId && i.order ? (
          <Link
            to="/orders/$id"
            params={{ id: i.orderId }}
            className="text-primary hover:underline"
          >
            {i.order.number} {i.order.title}
          </Link>
        ) : (
          '-'
        ),
    },
    { label: f.customerOrderNo, value: i.customerOrderNo ?? '-' },
    { label: f.billingMonth, value: i.billingMonth },
    { label: f.invoiceDate, value: i.invoiceDate },
    { label: f.dueDate, value: i.dueDate },
    {
      label: f.total,
      value: <Amount value={i.total} currency={i.currency} className="text-lg font-semibold" />,
    },
  ]
  return (
    <SectionCard title={t('invoice.sections.basic')}>
      <Descriptions items={items} columns={2} />
    </SectionCard>
  )
}

/** 明細と合計：金額・精算額・消費税は后台で計算した値 */
function Lines({ invoice: i }: { invoice: Invoice }) {
  const { t } = useTranslation()
  const { f, lf, taxLabel, settlementText, signedAmount } = useInvoiceLabels()
  const { unitLabel } = useOrderLabels()
  const columns: DataTableColumnDef<InvoiceLine>[] = [
    {
      accessorKey: 'item',
      header: lf.item,
      meta: { title: lf.item, mobile: 'title' },
      cell: ({ row }) => (
        <span>
          {row.original.item}
          {row.original.note && (
            <span className="block text-xs text-muted-foreground">{row.original.note}</span>
          )}
        </span>
      ),
    },
    {
      accessorKey: 'unitPrice',
      header: lf.unitPrice,
      meta: { title: lf.unitPrice, align: 'right' },
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          <Amount value={row.original.unitPrice} currency={i.currency} />
          <span className="text-xs text-muted-foreground"> / {unitLabel(row.original.unit)}</span>
        </span>
      ),
    },
    {
      accessorKey: 'quantity',
      header: lf.quantity,
      meta: { title: lf.quantity, align: 'right' },
      // 時間単位の明細：数量と承認済み作業時間を比べる
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          {row.original.quantity}
          {row.original.unit === 'hour' && (
            <ApprovedHours approved={row.original.approvedHours} entered={row.original.quantity} />
          )}
        </span>
      ),
    },
    {
      accessorKey: 'amount',
      header: lf.amount,
      meta: { title: lf.amount, align: 'right' },
      cell: ({ row }) => <Amount value={row.original.amount} currency={i.currency} />,
    },
    {
      id: 'settlement',
      header: lf.settlement,
      meta: { title: lf.settlement },
      cell: ({ row }) => {
        const text = settlementText(row.original)
        if (!text) return '-'
        return (
          <span className="whitespace-nowrap">
            {text}
            {row.original.settlementAmount != null &&
              Number(row.original.settlementAmount) !== 0 && (
                <span className="block text-xs">
                  {signedAmount(row.original.settlementAmount, i.currency)}
                </span>
              )}
            <ApprovedHours approved={row.original.approvedHours} entered={row.original.workHours} />
          </span>
        )
      },
    },
    {
      accessorKey: 'taxCategory',
      header: lf.taxCategory,
      meta: { title: lf.taxCategory },
      cell: ({ row }) => taxLabel(row.original.taxCategory),
    },
  ]
  const taxRowLabel = (c: TaxCategory, rate: number) =>
    c === 'exempt' ? t('invoice.exemptRow') : t('invoice.taxRow', { rate })
  return (
    <SectionCard title={t('invoice.sections.lines')} testId="invoice-lines">
      <DataTable columns={columns} data={i.lines} />
      <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto] md:items-start">
        <table className="w-full max-w-md text-sm" data-testid="invoice-tax-breakdown">
          <caption className="mb-1 text-left font-medium">
            {t('invoice.taxBreakdown.title')}
          </caption>
          <thead className="text-muted-foreground">
            <tr className="border-b">
              <th className="py-1 text-left font-normal">{t('invoice.taxBreakdown.rate')}</th>
              <th className="py-1 text-right font-normal">{t('invoice.taxBreakdown.base')}</th>
              <th className="py-1 text-right font-normal">{t('invoice.taxBreakdown.tax')}</th>
            </tr>
          </thead>
          <tbody>
            {i.taxes.map((x) => (
              <tr key={x.taxCategory} className="border-b last:border-0">
                <td className="py-1">{taxRowLabel(x.taxCategory, x.rate)}</td>
                <td className="py-1 text-right tabular-nums">
                  <Amount value={x.base} currency={i.currency} />
                </td>
                <td className="py-1 text-right tabular-nums">
                  {x.taxCategory === 'exempt' ? (
                    '—'
                  ) : (
                    <Amount value={x.tax} currency={i.currency} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl
          className="grid min-w-64 grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm"
          data-testid="invoice-totals"
        >
          <dt className="text-muted-foreground">{f.subtotal}</dt>
          <dd className="text-right tabular-nums">
            <Amount value={i.subtotal} currency={i.currency} />
          </dd>
          <dt className="text-muted-foreground">{f.tax}</dt>
          <dd className="text-right tabular-nums">
            <Amount value={i.tax} currency={i.currency} />
          </dd>
          <dt className="border-t pt-1 font-medium">{f.total}</dt>
          <dd className="border-t pt-1 text-right text-base font-semibold tabular-nums">
            <Amount value={i.total} currency={i.currency} />
          </dd>
        </dl>
      </div>
    </SectionCard>
  )
}

/** 入金：入金済み額・残高・入金状況と消込した入金 */
function Payments({ invoice: i }: { invoice: Invoice }) {
  const { t } = useTranslation()
  const { f } = useInvoiceLabels()
  const can = useAccess()
  const columns: DataTableColumnDef<Invoice['payments'][number]>[] = [
    {
      accessorKey: 'paymentDate',
      header: t('invoice.paymentsCard.paymentDate'),
      meta: { title: t('invoice.paymentsCard.paymentDate'), mobile: 'title' },
      cell: ({ row }) =>
        can('payment:edit') ? (
          <Link
            to="/payments/$id"
            params={{ id: row.original.paymentId }}
            className="text-primary hover:underline"
          >
            {row.original.paymentDate}
          </Link>
        ) : (
          row.original.paymentDate
        ),
    },
    {
      accessorKey: 'amount',
      header: t('invoice.paymentsCard.amount'),
      meta: { title: t('invoice.paymentsCard.amount'), align: 'right' },
      cell: ({ row }) => <Amount value={row.original.amount} currency={i.currency} />,
    },
    {
      accessorKey: 'fee',
      header: t('invoice.paymentsCard.fee'),
      meta: { title: t('invoice.paymentsCard.fee'), align: 'right' },
      cell: ({ row }) => <Amount value={row.original.fee} currency={i.currency} />,
    },
  ]
  return (
    <SectionCard title={t('invoice.paymentsCard.title')} testId="invoice-payments">
      <div className="space-y-4">
        <Descriptions
          columns={3}
          items={[
            { label: f.paymentStatus, value: <PaymentState invoice={i} /> },
            { label: f.paidAmount, value: <Amount value={i.paidAmount} currency={i.currency} /> },
            {
              label: f.balance,
              value: <Amount value={i.balance} currency={i.currency} className="font-semibold" />,
            },
          ]}
        />
        <DataTable
          columns={columns}
          data={i.payments}
          rowKey="paymentId"
          emptyText={t('invoice.paymentsCard.empty')}
        />
        {i.status === 'issued' && i.paymentStatus !== 'paid' && can('payment:edit') && (
          <Button asChild variant="outline" size="sm">
            <Link to="/payments/new" search={{ partnerId: i.partnerId }}>
              <PlusIcon />
              {t('payment.create')}
            </Link>
          </Button>
        )}
      </div>
    </SectionCard>
  )
}

function Other({ invoice: i }: { invoice: Invoice }) {
  const { t } = useTranslation()
  const { f } = useInvoiceLabels()
  const items: DescriptionItem[] = [
    { label: f.note, value: <span className="whitespace-pre-wrap">{i.note ?? '-'}</span>, span: 2 },
    {
      label: f.issuedAt,
      value: i.issuedAt
        ? `${formatDateTime(i.issuedAt)}${i.issuedByName ? ` ${i.issuedByName}` : ''}`
        : '-',
    },
    ...(i.status === 'cancelled'
      ? [
          {
            label: f.cancelledAt,
            value: i.cancelledAt
              ? `${formatDateTime(i.cancelledAt)}${i.cancelledByName ? ` ${i.cancelledByName}` : ''}`
              : '-',
          },
          {
            label: f.cancelReason,
            value: <span className="whitespace-pre-wrap">{i.cancelReason ?? '-'}</span>,
          },
        ]
      : []),
    {
      label: t('common.lastUpdated'),
      value: <UpdatedInfo at={i.updatedAt} by={i.updatedByName} />,
    },
  ]
  return (
    <SectionCard title={t('invoice.sections.other')}>
      <Descriptions items={items} columns={2} />
    </SectionCard>
  )
}

/** 修改历史：字段名・状態の表示を現在の言語に */
function History({ invoice }: { invoice: Invoice }) {
  const { f, statusMap } = useInvoiceLabels()
  const labels: ChangeLabels = {
    fields: { ...f, partnerId: f.partner, contactId: f.contact, orderId: f.order },
    value: (field, value) => {
      if (field === 'status' && typeof value === 'string')
        return statusMap[value.toLowerCase() as InvoiceStatus]?.label as string | undefined
      return undefined
    },
  }
  return (
    <Card>
      <CardContent>
        <ChangeHistory entityType="invoice" entityId={invoice.id} labels={labels} />
      </CardContent>
    </Card>
  )
}
