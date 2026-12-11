import { Link, useNavigate } from '@tanstack/react-router'
import { PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Access,
  Amount,
  DataTable,
  EnumTag,
  OptionSelect,
  SectionTitle,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { supplierBillHooks, useSupplierBillActions } from '@/services/supplier-bills'
import { APPROVED_PURCHASE, type Purchase } from '@/types/purchase'
import type { SupplierBill } from '@/types/supplier-bill'
import { useSupplierBillLabels } from './use-supplier-bill-labels'

const EMPTY: SupplierBill[] = []

/** 発注期間の月（新しい順） */
function periodMonths(p: Purchase) {
  const months: string[] = []
  for (let m = p.endDate.slice(0, 7); m >= p.startDate.slice(0, 7); m = shiftMonth(m, -1))
    months.push(m)
  return months
}

/** 発注詳細の「仕入」：月ごとの仕入と、対象月を選んで発注から登録 */
export function PurchaseBills({ purchase }: { purchase: Purchase }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { f, statusMap } = useSupplierBillLabels()
  const { generate } = useSupplierBillActions()
  const { data, isFetching } = supplierBillHooks.useList({
    purchaseOrderId: purchase.id,
    pageSize: 100,
    sort: 'billingMonth.desc',
  })
  const bills = data?.list ?? EMPTY
  const billed = new Set(bills.map((b) => b.billingMonth))
  const open = periodMonths(purchase).filter((m) => !billed.has(m))
  // 既定は先月（発注期間外なら期間内で最も新しい未登録の月）
  const last = shiftMonth(currentMonth(), -1)
  const [month, setMonth] = useState<string>()
  const selected = month ?? (open.includes(last) ? last : (open.find((m) => m <= last) ?? open[0]))
  const billable = APPROVED_PURCHASE.includes(purchase.status)

  const columns: DataTableColumnDef<SupplierBill>[] = [
    { accessorKey: 'billingMonth', header: f.billingMonth, meta: { title: f.billingMonth } },
    {
      accessorKey: 'number',
      header: f.number,
      meta: { title: f.number, mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/supplier-bills/$id"
          params={{ id: row.original.id }}
          className="text-primary hover:underline"
        >
          {row.original.number}
        </Link>
      ),
    },
    {
      accessorKey: 'total',
      header: f.total,
      meta: { title: f.total, align: 'right' },
      cell: ({ row }) => <Amount value={row.original.total} currency={row.original.currency} />,
    },
    { accessorKey: 'dueDate', header: f.dueDate, meta: { title: f.dueDate } },
    {
      accessorKey: 'status',
      header: f.status,
      meta: { title: f.status },
      cell: ({ row }) => <EnumTag value={row.original.status} map={statusMap} />,
    },
  ]

  return (
    <Card className="gap-4" data-testid="purchase-bills">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {t('supplierBill.purchaseCard.title')}
          </SectionTitle>
          <CardDescription>{t('supplierBill.purchaseCard.description')}</CardDescription>
        </div>
        {billable && selected && (
          <Access permission="purchase:edit">
            <div className="flex items-center gap-2">
              <OptionSelect
                aria-label={f.billingMonth}
                className="w-32"
                value={selected}
                options={open.map((m) => ({ value: m, label: m }))}
                onChange={(v) => setMonth(v || undefined)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={generate.isPending}
                onClick={async () => {
                  const bill = await generate.mutateAsync({
                    purchaseOrderId: purchase.id,
                    month: selected,
                  })
                  await navigate({ to: '/supplier-bills/$id/edit', params: { id: bill.id } })
                }}
              >
                <PlusIcon />
                {t('supplierBill.purchaseCard.create')}
              </Button>
            </div>
          </Access>
        )}
      </CardHeader>
      <CardContent>
        <DataTable
          columns={columns}
          data={bills}
          loading={isFetching}
          emptyText={t('supplierBill.purchaseCard.empty')}
        />
      </CardContent>
    </Card>
  )
}
