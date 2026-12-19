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
import { useOrderLabels } from '@/components/order/use-order-labels'
import { purchaseHooks } from '@/services/purchase-orders'
import { partnerLabel, type Partner } from '@/types/partner'
import type { Project } from '@/types/project'
import type { Purchase } from '@/types/purchase'
import { usePurchaseLabels } from './use-purchase-labels'

const EMPTY: Purchase[] = []
const LIMIT = 10

/** この仕入先への発注（取引先詳細）。発注の参照権限がある人だけに表示する */
export function PartnerPurchases({ partner }: { partner: Partner }) {
  const { t } = useTranslation()
  return (
    <PurchaseCard
      filter={{ partnerId: partner.id }}
      title={t('purchase.partnerCard.title')}
      description={t('purchase.partnerCard.description')}
      testId="partner-purchases"
    />
  )
}

/** このプロジェクトの発注（プロジェクト詳細。受注のない発注も含む）。発注の参照権限がある人だけに表示する */
export function ProjectPurchases({ project }: { project: Project }) {
  const { t } = useTranslation()
  return (
    <PurchaseCard
      filter={{ projectId: project.id }}
      title={t('purchase.projectCard.title')}
      description={t('purchase.projectCard.description')}
      testId="project-purchases"
      showPartner
    />
  )
}

/** 発注の一覧カード（新しい順に最大 10 件）。「新建」は同じ取引先・プロジェクトを指定して開く */
function PurchaseCard({
  filter,
  title,
  description,
  testId,
  showPartner,
}: {
  filter: { partnerId: string } | { projectId: string }
  title: string
  description: string
  testId: string
  showPartner?: boolean
}) {
  const { t } = useTranslation()
  const { f, statusMap } = usePurchaseLabels()
  const { periodLabel } = useOrderLabels()
  const { data, isFetching } = purchaseHooks.useList({
    ...filter,
    pageSize: LIMIT,
    sort: 'number.desc',
  })
  const total = data?.total ?? 0

  const columns: DataTableColumnDef<Purchase>[] = [
    { accessorKey: 'number', header: f.number, meta: { title: f.number, mobile: 'hidden' } },
    {
      accessorKey: 'title',
      header: f.title,
      meta: { title: f.title, mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/purchase-orders/$id"
          params={{ id: row.original.id }}
          className="text-primary hover:underline"
        >
          {row.original.title}
          {showPartner && (
            <span className="block text-xs text-muted-foreground">
              {partnerLabel(row.original.partner)}
            </span>
          )}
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
    <Card className="gap-4" data-testid={testId}>
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {title}
          </SectionTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <div className="flex gap-2">
          {total > LIMIT && (
            <Button asChild variant="outline" size="sm">
              <Link to="/purchase-orders" search={filter}>
                {t('purchase.partnerCard.all')}
              </Link>
            </Button>
          )}
          <Access permission="purchase:edit">
            <Button asChild variant="outline" size="sm">
              <Link to="/purchase-orders/new" search={filter}>
                <PlusIcon />
                {t('purchase.create')}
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
          emptyText={t('purchase.partnerCard.empty')}
        />
      </CardContent>
    </Card>
  )
}
