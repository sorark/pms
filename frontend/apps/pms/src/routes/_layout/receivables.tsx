import { createFileRoute, Link } from '@tanstack/react-router'
import { DownloadIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn, requirePermission } from '@sorark/raku/core'
import { Amount, DataTable, PageContainer, type DataTableColumnDef } from '@sorark/raku/pro'
import { AiReportButton, useSubmitJob } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { receivablesApi, useReceivables } from '@/services/receivables'
import { partnerLabel } from '@/types/partner'
import { AGING_BUCKETS, type Aging, type ReceivableRow } from '@/types/receivable'
import { ReceivableTabs } from '@/components/finance-tabs'

export const Route = createFileRoute('/_layout/receivables')({
  beforeLoad: requirePermission('invoice:view'),
  component: ReceivablesPage,
})

/** 一覧の行：取引先・通貨ごと */
interface Row {
  key: string
  partner: Pick<ReceivableRow, 'partnerId' | 'partnerCode' | 'partnerName'>
  currency: string
  invoiceCount: number
  oldestDueDate: string
  aging: Aging
}

/** 期限を過ぎた残高は目立たせる（31 日以上は強く） */
const OVERDUE_CLASS: Record<string, string> = {
  overdue30: 'text-warning',
  overdue60: 'text-destructive',
  overdueOver60: 'font-semibold text-destructive',
}

/** 売掛金残高：取引先別・年齢別（支払期限からの経過日数） */
function ReceivablesPage() {
  const { t } = useTranslation()
  const { data } = useReceivables()
  const exportCsv = useSubmitJob(() => receivablesApi.export())
  const f = (k: keyof Aging | 'partner' | 'invoiceCount' | 'oldestDueDate') =>
    t(`receivable.fields.${k}`)

  const amount = (k: keyof Aging) =>
    ({
      id: k,
      header: f(k),
      meta: { title: f(k), align: 'right' },
      cell: ({ row }) => {
        const v = row.original.aging[k]
        const zero = Number(v) === 0
        return (
          <Amount
            value={v}
            currency={row.original.currency}
            className={zero ? 'text-muted-foreground' : OVERDUE_CLASS[k]}
          />
        )
      },
    }) satisfies DataTableColumnDef<Row>

  const columns: DataTableColumnDef<Row>[] = [
    {
      id: 'partner',
      header: f('partner'),
      meta: { title: f('partner'), mobile: 'title' },
      cell: ({ row }) => {
        const p = row.original.partner
        return (
          <Link
            to="/invoices"
            search={{ partnerId: p.partnerId, payment: 'outstanding' }}
            className="text-primary hover:underline"
          >
            {partnerLabel({ code: p.partnerCode, name: p.partnerName })}
          </Link>
        )
      },
    },
    {
      accessorKey: 'invoiceCount',
      header: f('invoiceCount'),
      meta: { title: f('invoiceCount'), align: 'right' },
    },
    {
      id: 'oldestDueDate',
      header: f('oldestDueDate'),
      meta: { title: f('oldestDueDate'), mobile: 'hidden' },
      cell: ({ row }) => row.original.oldestDueDate,
    },
    ...AGING_BUCKETS.map(amount),
    {
      ...amount('total'),
      cell: ({ row }) => (
        <Amount
          value={row.original.aging.total}
          currency={row.original.currency}
          className="font-semibold"
        />
      ),
    },
  ]

  const rows: Row[] =
    data?.rows.map((r) => ({
      key: `${r.partnerId}-${r.currency}`,
      partner: r,
      currency: r.currency,
      invoiceCount: r.invoiceCount,
      oldestDueDate: r.oldestDueDate,
      aging: r.aging,
    })) ?? []

  return (
    <PageContainer
      tabs={<ReceivableTabs />}
      title={t('receivable.title')}
      description={data ? t('receivable.description', { date: data.asOf }) : undefined}
      extra={
        <>
          <AiReportButton report="pms.receivables">{t('aiReport.receivables')}</AiReportButton>
          <Button
            variant="outline"
            disabled={exportCsv.isPending}
            onClick={() => exportCsv.mutate()}
          >
            <DownloadIcon />
            {t('receivable.export')}
          </Button>
        </>
      }
    >
      {!data ? (
        <Skeleton className="h-64" />
      ) : (
        <div className="space-y-4">
          {data.totals.map((x) => (
            <section
              key={x.currency}
              aria-label={`${t('receivable.total')} ${x.currency}`}
              data-testid="receivable-totals"
              className="grid grid-cols-2 gap-3 md:grid-cols-5"
            >
              {([...AGING_BUCKETS, 'total'] as const).map((k) => (
                <Card key={k} className="gap-1 py-3">
                  <CardContent className="space-y-1 px-4">
                    <div className="text-xs text-muted-foreground">
                      {k === 'total'
                        ? `${f(k)}（${t('receivable.invoices', { count: x.invoiceCount })}）`
                        : f(k)}
                    </div>
                    <Amount
                      value={x.aging[k]}
                      currency={x.currency}
                      className={cn(
                        'text-lg tabular-nums',
                        Number(x.aging[k]) === 0
                          ? 'text-muted-foreground'
                          : k === 'total'
                            ? 'font-semibold'
                            : OVERDUE_CLASS[k],
                      )}
                    />
                  </CardContent>
                </Card>
              ))}
            </section>
          ))}
          <DataTable columns={columns} data={rows} rowKey="key" emptyText={t('receivable.empty')} />
        </div>
      )}
    </PageContainer>
  )
}
