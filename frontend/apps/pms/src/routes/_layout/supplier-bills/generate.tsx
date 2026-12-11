import { createFileRoute, Link } from '@tanstack/react-router'
import { PlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  Amount,
  DataTable,
  OptionSelect,
  PageContainer,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { Label } from '@sorark/raku/ui/label'
import { currentMonth, monthOptions, shiftMonth } from '@/components/invoice/form-values'
import { useSupplierBillCandidates, useSupplierBillActions } from '@/services/supplier-bills'
import { MONTH_PATTERN } from '@/types/invoice'
import { partnerLabel } from '@/types/partner'
import type { SupplierBillCandidate } from '@/types/supplier-bill'

const searchSchema = z.object({
  month: z.string().regex(MONTH_PATTERN).optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/supplier-bills/generate')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('purchase:edit'),
  component: SupplierBillGeneratePage,
})

const EMPTY: SupplierBillCandidate[] = []

/** 発注から仕入を登録：対象月（既定は先月）の、仕入がまだない発注。登録すると編集画面で実績を入力する */
function SupplierBillGeneratePage() {
  const { t } = useTranslation()
  const navigate = Route.useNavigate()
  const { month = shiftMonth(currentMonth(), -1) } = Route.useSearch()
  const { data, isFetching } = useSupplierBillCandidates(month)
  const { generate } = useSupplierBillActions()

  const columns: DataTableColumnDef<SupplierBillCandidate>[] = [
    {
      accessorKey: 'number',
      header: t('purchase.fields.number'),
      meta: { title: t('purchase.fields.number'), mobile: 'hidden' },
    },
    {
      accessorKey: 'title',
      header: t('purchase.fields.title'),
      meta: { title: t('purchase.fields.title'), mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/purchase-orders/$id"
          params={{ id: row.original.purchaseOrderId }}
          className="group block"
        >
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
      id: 'dept',
      header: t('purchase.fields.dept'),
      meta: { title: t('purchase.fields.dept') },
      cell: ({ row }) => row.original.dept?.name ?? '-',
    },
    {
      id: 'owner',
      header: t('purchase.fields.owner'),
      meta: { title: t('purchase.fields.owner') },
      cell: ({ row }) => row.original.owner?.name ?? '-',
    },
    {
      accessorKey: 'amount',
      header: t('purchase.fields.amount'),
      meta: { title: t('purchase.fields.amount'), align: 'right' },
      cell: ({ row }) => <Amount value={row.original.amount} currency={row.original.currency} />,
    },
    {
      id: 'actions',
      header: '',
      meta: { mobile: 'actions' },
      cell: ({ row }) => (
        <Button
          size="sm"
          variant="outline"
          disabled={generate.isPending}
          onClick={async () => {
            const bill = await generate.mutateAsync({
              purchaseOrderId: row.original.purchaseOrderId,
              month,
            })
            await navigate({ to: '/supplier-bills/$id/edit', params: { id: bill.id } })
          }}
        >
          <PlusIcon />
          {t('supplierBill.generate.create')}
        </Button>
      ),
    },
  ]

  return (
    <PageContainer
      title={t('supplierBill.generate.title')}
      description={t('supplierBill.generate.description')}
      back="/supplier-bills"
    >
      <Card>
        <CardContent className="space-y-4">
          <div className="grid w-40 gap-2">
            <Label htmlFor="generate-month">{t('supplierBill.generate.month')}</Label>
            <OptionSelect
              id="generate-month"
              value={month}
              options={monthOptions(month)}
              onChange={(v) => void navigate({ search: { month: v || undefined }, replace: true })}
            />
          </div>
          <DataTable
            columns={columns}
            data={data ?? EMPTY}
            rowKey="purchaseOrderId"
            loading={isFetching}
            emptyText={t('supplierBill.generate.empty')}
          />
        </CardContent>
      </Card>
    </PageContainer>
  )
}
