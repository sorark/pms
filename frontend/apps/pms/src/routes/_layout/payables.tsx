import { useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { WalletIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { cn, requirePermission, useAccess } from '@sorark/raku/core'
import {
  Amount,
  DataTable,
  ModalForm,
  PageContainer,
  SearchForm,
  SectionTitle,
  StatusTag,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { tokyoToday } from '@/components/supplier-payment/form-values'
import { supplierRemoteOptions } from '@/services/partners'
import { supplierBillHooks } from '@/services/supplier-bills'
import { useBatchPayment, usePayables } from '@/services/supplier-payments'
import type { PayableRow } from '@/types/payable'
import { partnerLabel } from '@/types/partner'
import type { SupplierBill } from '@/types/supplier-bill'
import { MAX_BATCH_BILLS, supplierPaymentBatchSchema } from '@/types/supplier-payment'
import { PayableTabs } from '@/components/finance-tabs'

const searchSchema = z.object({
  partnerId: z.string().optional().catch(undefined),
  /** 支払予定日（以前） */
  dueTo: z.string().optional().catch(undefined),
})
type PayableSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/payables')({
  validateSearch: (search: Record<string, unknown>): PayableSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('payable:view'),
  component: PayablesPage,
})

const EMPTY: SupplierBill[] = []
const isZero = (v: string) => Number(v) === 0

/** 買掛金：仕入先別の残高と、支払予定（確定した残高のある仕入）。選んだ仕入をまとめて支払登録する */
function PayablesPage() {
  const { t } = useTranslation()
  const { data } = usePayables()
  const f = (
    k: 'partner' | 'transferFeeBearer' | 'billCount' | 'nextDueDate' | 'overdue' | 'balance',
  ) => t(`payable.fields.${k}`)

  const columns: DataTableColumnDef<PayableRow>[] = [
    {
      id: 'partner',
      header: f('partner'),
      meta: { title: f('partner'), mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/payables"
          search={(prev) => ({ ...prev, partnerId: row.original.partnerId })}
          className="text-primary hover:underline"
        >
          {partnerLabel({ code: row.original.partnerCode, name: row.original.partnerName })}
        </Link>
      ),
    },
    {
      id: 'transferFeeBearer',
      header: f('transferFeeBearer'),
      meta: { title: f('transferFeeBearer'), mobile: 'hidden' },
      cell: ({ row }) => t(`partner.feeBearers.${row.original.transferFeeBearer}`),
    },
    {
      accessorKey: 'billCount',
      header: f('billCount'),
      meta: { title: f('billCount'), align: 'right' },
    },
    { accessorKey: 'nextDueDate', header: f('nextDueDate'), meta: { title: f('nextDueDate') } },
    {
      id: 'overdue',
      header: f('overdue'),
      meta: { title: f('overdue'), align: 'right' },
      cell: ({ row }) => (
        <Amount
          value={row.original.overdue}
          currency={row.original.currency}
          className={isZero(row.original.overdue) ? 'text-muted-foreground' : 'text-destructive'}
        />
      ),
    },
    {
      id: 'balance',
      header: f('balance'),
      meta: { title: f('balance'), align: 'right' },
      cell: ({ row }) => (
        <Amount
          value={row.original.balance}
          currency={row.original.currency}
          className="font-semibold"
        />
      ),
    },
  ]

  return (
    <PageContainer
      tabs={<PayableTabs />}
      title={t('payable.title')}
      description={data ? t('payable.description', { date: data.asOf }) : undefined}
    >
      {!data ? (
        <Skeleton className="h-64" />
      ) : (
        <div className="space-y-6">
          {data.totals.map((x) => (
            <section
              key={x.currency}
              aria-label={`${t('payable.total')} ${x.currency}`}
              data-testid="payable-totals"
              className="grid grid-cols-2 gap-3 md:grid-cols-3"
            >
              {(
                [
                  ['balance', x.balance, t('payable.bills', { count: x.billCount })],
                  ['overdue', x.overdue, null],
                ] as const
              ).map(([k, v, extra]) => (
                <Card key={k} className="gap-1 py-3">
                  <CardContent className="space-y-1 px-4">
                    <div className="text-xs text-muted-foreground">
                      {f(k)}
                      {extra && `（${extra}）`}
                    </div>
                    <Amount
                      value={v}
                      currency={x.currency}
                      className={cn(
                        'text-lg tabular-nums',
                        isZero(v)
                          ? 'text-muted-foreground'
                          : k === 'overdue'
                            ? 'text-destructive'
                            : 'font-semibold',
                      )}
                    />
                  </CardContent>
                </Card>
              ))}
            </section>
          ))}
          <DataTable
            columns={columns}
            data={data.rows}
            rowKey={(r) => `${r.partnerId}-${r.currency}`}
            emptyText={t('payable.empty')}
          />
          <Schedule />
        </div>
      )}
    </PageContainer>
  )
}

/** 支払予定：確定した残高のある仕入（支払予定日順）。経理は選んでまとめて支払登録する */
function Schedule() {
  const { t } = useTranslation()
  const can = useAccess()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const [selected, setSelected] = useState<SupplierBill[]>([])
  // 登録後は選択を解除する（表を作り直す）
  const [round, setRound] = useState(0)
  const batch = useBatchPayment()
  const today = tokyoToday()
  const { data, isFetching } = supplierBillHooks.useList({
    paymentStatus: 'open',
    sort: 'dueDate.asc',
    page: 1,
    pageSize: 100,
    ...search,
  })
  const f = (k: 'number' | 'partner' | 'purchaseOrder' | 'billingMonth' | 'dueDate' | 'total') =>
    t(`supplierBill.fields.${k}`)
  const editable = can('payable:edit')

  const columns: DataTableColumnDef<SupplierBill>[] = [
    {
      accessorKey: 'dueDate',
      header: f('dueDate'),
      meta: { title: f('dueDate'), width: 150 },
      cell: ({ row }) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          {row.original.dueDate}
          {row.original.dueDate < today && (
            <StatusTag color="error">{t('supplierPayment.overdue')}</StatusTag>
          )}
        </span>
      ),
    },
    {
      id: 'partner',
      header: f('partner'),
      meta: { title: f('partner'), mobile: 'title' },
      cell: ({ row }) => partnerLabel(row.original.partner),
    },
    {
      accessorKey: 'number',
      header: f('number'),
      meta: { title: f('number') },
      cell: ({ row }) => (
        <span>
          <Link
            to="/supplier-bills/$id"
            params={{ id: row.original.id }}
            className="text-primary hover:underline"
          >
            {row.original.number}
          </Link>
          <span className="block text-xs text-muted-foreground">
            {row.original.purchaseOrder?.name}（{row.original.billingMonth}）
          </span>
        </span>
      ),
    },
    {
      id: 'total',
      header: f('total'),
      meta: { title: f('total'), align: 'right', mobile: 'hidden' },
      cell: ({ row }) => <Amount value={row.original.total} currency={row.original.currency} />,
    },
    {
      id: 'balance',
      header: t('supplierPayment.fields.balance'),
      meta: { title: t('supplierPayment.fields.balance'), align: 'right' },
      cell: ({ row }) => (
        <span className="inline-flex flex-wrap items-center justify-end gap-1">
          {row.original.paymentStatus === 'partial' && (
            <StatusTag color="warning">{t('supplierBill.paymentStatuses.partial')}</StatusTag>
          )}
          <Amount
            value={row.original.balance}
            currency={row.original.currency}
            className="font-medium"
          />
        </span>
      ),
    },
  ]

  return (
    <section className="space-y-3" aria-label={t('payable.schedule.title')}>
      <div className="space-y-1">
        <SectionTitle as="h2" className="text-base">
          {t('payable.schedule.title')}
        </SectionTitle>
        <p className="text-sm text-muted-foreground">{t('payable.schedule.description')}</p>
      </div>
      <SearchForm
        fields={[
          {
            name: 'partnerId',
            label: f('partner'),
            type: 'combobox',
            remote: supplierRemoteOptions,
          },
          { name: 'dueTo', label: t('payable.schedule.dueTo'), type: 'date' },
        ]}
        values={search}
        onSearch={(v) => navigate({ search: v as PayableSearch, replace: true })}
      />
      <DataTable
        key={round}
        columns={columns}
        data={data?.list ?? EMPTY}
        loading={isFetching}
        emptyText={t('payable.schedule.empty')}
        selectable={editable}
        onSelectionChange={setSelected}
        toolbar={
          editable && (
            <ModalForm
              title={t('payable.batch.title')}
              description={t('payable.batch.description', { count: selected.length })}
              trigger={
                <Button
                  size="sm"
                  disabled={selected.length === 0 || selected.length > MAX_BATCH_BILLS}
                >
                  <WalletIcon />
                  {t('payable.batch.open', { count: selected.length })}
                </Button>
              }
              schema={supplierPaymentBatchSchema}
              fields={[
                {
                  name: 'paymentDate',
                  label: t('supplierPayment.fields.paymentDate'),
                  type: 'date',
                },
              ]}
              defaultValues={{ paymentDate: today }}
              submitText={t('payable.batch.submit')}
              onSubmit={async ({ paymentDate }) => {
                const created = await batch.mutateAsync({
                  paymentDate,
                  billIds: selected.map((b) => b.id),
                })
                toast.success(t('payable.batch.done', { count: created.length }), {
                  action: {
                    label: t('payable.batch.toPayments'),
                    onClick: () =>
                      void navigate({
                        to: '/supplier-payments',
                        search: { from: paymentDate, to: paymentDate },
                      }),
                  },
                })
                setSelected([])
                setRound((r) => r + 1)
              }}
            />
          )
        }
      />
    </section>
  )
}
