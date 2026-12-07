import { Link } from '@tanstack/react-router'
import { PlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  Access,
  Amount,
  DataTable,
  EnumTag,
  SectionTitle,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { orderHooks } from '@/services/orders'
import type { Order } from '@/types/order'
import type { Partner } from '@/types/partner'
import { useOrderLabels } from './use-order-labels'

const EMPTY: Order[] = []
const LIMIT = 10

/** この顧客の受注（取引先詳細）。受注の参照権限がある人だけに表示する */
export function PartnerOrders({ partner }: { partner: Partner }) {
  const { t } = useTranslation()
  const { f, statusMap, periodLabel } = useOrderLabels()
  const { data, isFetching } = orderHooks.useList({
    partnerId: partner.id,
    pageSize: LIMIT,
    sort: 'number.desc',
  })
  const total = data?.total ?? 0

  const columns: DataTableColumnDef<Order>[] = [
    { accessorKey: 'number', header: f.number, meta: { title: f.number, mobile: 'hidden' } },
    {
      accessorKey: 'title',
      header: f.title,
      meta: { title: f.title, mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/orders/$id"
          params={{ id: row.original.id }}
          className="text-primary hover:underline"
        >
          {row.original.title}
        </Link>
      ),
    },
    {
      id: 'period',
      header: f.period,
      meta: { title: f.period },
      cell: ({ row }) => periodLabel(row.original.startDate, row.original.endDate),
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

  return (
    <Card className="gap-4" data-testid="partner-orders">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {t('order.partnerCard.title')}
          </SectionTitle>
          <CardDescription>{t('order.partnerCard.description')}</CardDescription>
        </div>
        <div className="flex gap-2">
          {total > LIMIT && (
            <Button asChild variant="outline" size="sm">
              <Link to="/orders" search={{ partnerId: partner.id }}>
                {t('order.partnerCard.all')}
              </Link>
            </Button>
          )}
          <Access permission="order:edit">
            <Button asChild variant="outline" size="sm">
              <Link to="/orders/new" search={{ partnerId: partner.id }}>
                <PlusIcon />
                {t('order.create')}
              </Link>
            </Button>
          </Access>
        </div>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={columns}
          data={data?.list ?? EMPTY}
          loading={isFetching}
          emptyText={t('order.partnerCard.empty')}
        />
      </CardContent>
    </Card>
  )
}
