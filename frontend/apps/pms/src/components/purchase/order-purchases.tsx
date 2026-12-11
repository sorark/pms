import { Link } from '@tanstack/react-router'
import { PlusIcon } from 'lucide-react'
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
import { purchaseHooks, useMargin } from '@/services/purchase-orders'
import type { Order } from '@/types/order'
import { partnerLabel } from '@/types/partner'
import type { Margin, Purchase } from '@/types/purchase'
import { rateText, usePurchaseLabels } from './use-purchase-labels'

const EMPTY: Purchase[] = []
type MarginLine = Margin['lines'][number]

/**
 * 受注詳細の「発注・粗利」：受注金額 − 発注金額（取消以外）と受注明細ごとの粗利、この受注の発注。
 * 発注の参照権限がある人だけに表示する（金額はすべて后台で計算）
 */
export function OrderPurchases({ order }: { order: Order }) {
  const { t } = useTranslation()
  const { f, statusMap } = usePurchaseLabels()
  const { data: margin } = useMargin(order.id)
  const { data, isFetching } = purchaseHooks.useList({
    salesOrderId: order.id,
    pageSize: 100,
    sort: 'number.asc',
  })
  const currency = margin?.currency ?? order.currency
  const amount = (v?: string) => (v == null ? '-' : <Amount value={v} currency={currency} />)
  const canPurchase = order.status !== 'lost' && order.status !== 'cancelled'

  const columns: DataTableColumnDef<Purchase>[] = [
    {
      accessorKey: 'number',
      header: f.number,
      meta: { title: f.number, mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/purchase-orders/$id"
          params={{ id: row.original.id }}
          className="text-primary hover:underline"
        >
          {row.original.number}
        </Link>
      ),
    },
    {
      id: 'partner',
      header: f.partner,
      meta: { title: f.partner },
      cell: ({ row }) => partnerLabel(row.original.partner),
    },
    {
      accessorKey: 'amount',
      header: f.amount,
      meta: { title: f.amount, align: 'right' },
      cell: ({ row }) => <Amount value={row.original.amount} currency={row.original.currency} />,
    },
    {
      accessorKey: 'status',
      header: f.status,
      meta: { title: f.status },
      cell: ({ row }) => <EnumTag value={row.original.status} map={statusMap} />,
    },
  ]

  const lineColumns: DataTableColumnDef<MarginLine>[] = [
    {
      accessorKey: 'item',
      header: t('order.line.item'),
      meta: { title: t('order.line.item'), mobile: 'title' },
      cell: ({ row }) => (
        <span>
          {row.original.item}
          {row.original.employee && (
            <span className="block text-xs text-muted-foreground">
              {row.original.employee.code} {row.original.employee.name}
            </span>
          )}
        </span>
      ),
    },
    {
      accessorKey: 'salesAmount',
      header: t('purchase.margin.salesAmount'),
      meta: { title: t('purchase.margin.salesAmount'), align: 'right' },
      cell: ({ row }) => amount(row.original.salesAmount),
    },
    {
      accessorKey: 'purchaseAmount',
      header: t('purchase.margin.purchaseAmount'),
      meta: { title: t('purchase.margin.purchaseAmount'), align: 'right' },
      cell: ({ row }) => amount(row.original.purchaseAmount),
    },
    {
      accessorKey: 'grossProfit',
      header: t('purchase.margin.grossProfit'),
      meta: { title: t('purchase.margin.grossProfit'), align: 'right' },
      cell: ({ row }) => amount(row.original.grossProfit),
    },
    {
      accessorKey: 'grossProfitRate',
      header: t('purchase.margin.rate'),
      meta: { title: t('purchase.margin.rate'), align: 'right' },
      cell: ({ row }) => rateText(row.original.grossProfitRate),
    },
  ]

  return (
    <Card className="gap-4" data-testid="order-purchases">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {t('purchase.orderCard.title')}
          </SectionTitle>
          <CardDescription>{t('purchase.orderCard.description')}</CardDescription>
        </div>
        {canPurchase && (
          <Access permission="purchase:edit">
            <Button asChild variant="outline" size="sm">
              <Link to="/purchase-orders/new" search={{ salesOrderId: order.id }}>
                <PlusIcon />
                {t('purchase.orderCard.create')}
              </Link>
            </Button>
          </Access>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <Descriptions
          columns={2}
          items={[
            { label: t('purchase.margin.salesAmount'), value: amount(margin?.salesAmount) },
            { label: t('purchase.margin.purchaseAmount'), value: amount(margin?.purchaseAmount) },
            {
              label: t('purchase.margin.grossProfit'),
              value: (
                <span className="font-semibold" data-testid="gross-profit">
                  {amount(margin?.grossProfit)}
                  <span className="ml-2 text-sm font-normal text-muted-foreground">
                    {rateText(margin?.grossProfitRate)}
                  </span>
                </span>
              ),
            },
          ]}
        />
        <DataTable
          columns={lineColumns}
          data={margin?.lines ?? []}
          emptyText={t('purchase.orderCard.empty')}
        />
        <DataTable
          columns={columns}
          data={data?.list ?? EMPTY}
          loading={isFetching}
          emptyText={t('purchase.orderCard.empty')}
        />
      </CardContent>
    </Card>
  )
}
