import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  DataTable,
  OptionSelect,
  PageContainer,
  StatusTag,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { Label } from '@sorark/raku/ui/label'
import { currentMonth, monthOptions, shiftMonth } from '@/components/invoice/form-values'
import { useInvoiceActions, useInvoiceCandidates } from '@/services/invoices'
import { MONTH_PATTERN, type InvoiceCandidate } from '@/types/invoice'
import { partnerLabel } from '@/types/partner'

const searchSchema = z.object({
  month: z.string().regex(MONTH_PATTERN).optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/invoices/generate')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('invoice:edit'),
  component: InvoiceGeneratePage,
})

const EMPTY: InvoiceCandidate[] = []

/** 受注から請求書の下書きを一括作成：対象月（既定は先月）の受注を選ぶ */
function InvoiceGeneratePage() {
  const { t } = useTranslation()
  const navigate = Route.useNavigate()
  const { month = shiftMonth(currentMonth(), -1) } = Route.useSearch()
  const { data, isFetching } = useInvoiceCandidates(month)
  const { generate } = useInvoiceActions()
  const [selected, setSelected] = useState<InvoiceCandidate[]>([])
  // 全明細が請求済みの受注は作成されない
  const targets = selected.filter((c) => c.invoicedLines < c.billableLines)

  const stateTag = (c: InvoiceCandidate) =>
    c.invoicedLines === 0 ? (
      <StatusTag color="default">{t('invoice.generate.notYet')}</StatusTag>
    ) : c.invoicedLines < c.billableLines ? (
      <StatusTag color="warning">{t('invoice.generate.partly')}</StatusTag>
    ) : (
      <StatusTag color="success">{t('invoice.generate.done')}</StatusTag>
    )

  const columns: DataTableColumnDef<InvoiceCandidate>[] = [
    {
      accessorKey: 'number',
      header: t('order.fields.number'),
      meta: { title: t('order.fields.number'), mobile: 'hidden' },
    },
    {
      accessorKey: 'title',
      header: t('order.fields.title'),
      meta: { title: t('order.fields.title'), mobile: 'title' },
      cell: ({ row }) => (
        <Link to="/orders/$id" params={{ id: row.original.orderId }} className="group block">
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
      id: 'owner',
      header: t('order.fields.owner'),
      meta: { title: t('order.fields.owner') },
      cell: ({ row }) => row.original.owner?.name ?? '-',
    },
    {
      accessorKey: 'billableLines',
      header: t('invoice.generate.billableLines'),
      meta: { title: t('invoice.generate.billableLines'), align: 'right' },
    },
    {
      id: 'state',
      header: t('invoice.generate.state'),
      meta: { title: t('invoice.generate.state') },
      cell: ({ row }) => stateTag(row.original),
    },
  ]

  return (
    <PageContainer
      title={t('invoice.generate.title')}
      description={t('invoice.generate.description')}
      back="/invoices"
    >
      <Card>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <div className="grid gap-2">
              <Label htmlFor="generate-month">{t('invoice.generate.month')}</Label>
              <OptionSelect
                id="generate-month"
                className="w-40"
                value={month}
                options={monthOptions(month)}
                onChange={(v) => {
                  setSelected([])
                  void navigate({ search: { month: v || undefined }, replace: true })
                }}
              />
            </div>
            <Button
              className="ml-auto"
              disabled={targets.length === 0 || generate.isPending}
              onClick={async () => {
                await generate.mutateAsync({ month, orderIds: targets.map((c) => c.orderId) })
                await navigate({ to: '/invoices', search: { month, status: 'draft' } })
              }}
            >
              {t('invoice.generate.submit', { count: targets.length })}
            </Button>
          </div>
          <DataTable
            key={month}
            columns={columns}
            data={data ?? EMPTY}
            rowKey="orderId"
            loading={isFetching}
            selectable
            onSelectionChange={setSelected}
            emptyText={t('invoice.generate.empty')}
          />
        </CardContent>
      </Card>
    </PageContainer>
  )
}
