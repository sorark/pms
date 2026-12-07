import { Link } from '@tanstack/react-router'
import { PlusIcon, TriangleAlertIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Access,
  Amount,
  DataTable,
  Descriptions,
  EnumTag,
  SectionTitle,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { invoiceHooks, useOrderBilling } from '@/services/invoices'
import type { Invoice } from '@/types/invoice'
import type { Order } from '@/types/order'
import { PaymentState } from './payment-state'
import { useInvoiceLabels } from './use-invoice-labels'

const EMPTY: Invoice[] = []

/** 受注詳細の「請求」：請求状況（已請求・剩余）と請求書。請求の参照権限がある人だけに表示する */
export function OrderInvoices({ order }: { order: Order }) {
  const { t } = useTranslation()
  const { f, statusMap } = useInvoiceLabels()
  const { data: billing } = useOrderBilling(order.id)
  const { data, isFetching } = invoiceHooks.useList({
    orderId: order.id,
    pageSize: 100,
    sort: 'billingMonth.desc',
  })
  // 受注 / 完了の受注だけ請求できる
  const billable = order.status === 'ordered' || order.status === 'completed'

  const columns: DataTableColumnDef<Invoice>[] = [
    { accessorKey: 'billingMonth', header: f.billingMonth, meta: { title: f.billingMonth } },
    {
      accessorKey: 'number',
      header: f.number,
      meta: { title: f.number, mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/invoices/$id"
          params={{ id: row.original.id }}
          className="text-primary hover:underline"
        >
          {row.original.number ?? t('invoice.statuses.draft')}
        </Link>
      ),
    },
    {
      accessorKey: 'subtotal',
      header: f.subtotal,
      meta: { title: f.subtotal, align: 'right' },
      cell: ({ row }) => <Amount value={row.original.subtotal} currency={row.original.currency} />,
    },
    {
      accessorKey: 'status',
      header: f.status,
      meta: { title: f.status },
      cell: ({ row }) => <EnumTag value={row.original.status} map={statusMap} />,
    },
    {
      id: 'payment',
      header: f.paymentStatus,
      meta: { title: f.paymentStatus },
      cell: ({ row }) => <PaymentState invoice={row.original} />,
    },
  ]

  const amount = (v: string | undefined) =>
    v == null ? '-' : <Amount value={v} currency={billing?.currency ?? order.currency} />

  return (
    <Card className="gap-4" data-testid="order-invoices">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {t('invoice.orderCard.title')}
          </SectionTitle>
          <CardDescription>{t('invoice.orderCard.description')}</CardDescription>
        </div>
        {billable && (
          <Access permission="invoice:edit">
            <Button asChild variant="outline" size="sm">
              <Link to="/invoices/new" search={{ orderId: order.id }}>
                <PlusIcon />
                {t('invoice.orderCard.create')}
              </Link>
            </Button>
          </Access>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <Descriptions
          columns={2}
          items={[
            { label: t('invoice.orderCard.orderAmount'), value: amount(billing?.orderAmount) },
            { label: t('invoice.orderCard.issuedAmount'), value: amount(billing?.issuedAmount) },
            { label: t('invoice.orderCard.draftAmount'), value: amount(billing?.draftAmount) },
            {
              label: t('invoice.orderCard.remainingAmount'),
              value: amount(billing?.remainingAmount),
            },
            { label: t('invoice.orderCard.paidAmount'), value: amount(billing?.paidAmount) },
          ]}
        />
        {billing?.over && (
          <p className="flex items-center gap-2 text-sm text-warning" role="status">
            <TriangleAlertIcon className="size-4" />
            {t('invoice.orderCard.over')}
          </p>
        )}
        <DataTable
          columns={columns}
          data={data?.list ?? EMPTY}
          loading={isFetching}
          emptyText={t('invoice.orderCard.empty')}
        />
      </CardContent>
    </Card>
  )
}
