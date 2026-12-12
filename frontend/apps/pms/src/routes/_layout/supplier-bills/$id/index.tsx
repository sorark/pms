import { createFileRoute, Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { CheckCheckIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { formatDateTime, requirePermission, useAccess } from '@sorark/raku/core'
import { useLocale } from '@sorark/raku/i18n'
import {
  Amount,
  ConfirmButton,
  DataTable,
  Descriptions,
  EnumTag,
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
import { FileList } from '@/components/file-list'
import { useInvoiceLabels } from '@/components/invoice/use-invoice-labels'
import { ApprovedHours } from '@/components/worktime/order-work-actuals'
import { useOrderLabels } from '@/components/order/use-order-labels'
import { ReopenSupplierBill } from '@/components/supplier-bill/reopen-supplier-bill'
import { SupplierBillNotFound } from '@/components/supplier-bill/supplier-bill-not-found'
import { useSupplierBillLabels } from '@/components/supplier-bill/use-supplier-bill-labels'
import { supplierBillHooks, useSupplierBillActions } from '@/services/supplier-bills'
import type { TaxCategory } from '@/types/invoice'
import { partnerLabel } from '@/types/partner'
import type {
  SupplierBill,
  SupplierBillLine,
  SupplierBillPayment,
  SupplierBillStatus,
  TaxRounding,
} from '@/types/supplier-bill'

const TABS = ['basic', 'history'] as const

const searchSchema = z.object({
  tab: z.enum(TABS).optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/supplier-bills/$id/')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('purchase:view'),
  component: SupplierBillDetailPage,
})

function SupplierBillDetailPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const { tab = 'basic' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: bill, isPending } = supplierBillHooks.useDetail(id)
  const remove = supplierBillHooks.useRemove()
  const { confirm } = useSupplierBillActions()
  const can = useAccess()
  const canViewHistory = can(SYSTEM_PERMISSIONS.auditView)
  const activeTab = tab === 'history' && !canViewHistory ? 'basic' : tab

  if (!bill) {
    return isPending ? <Skeleton className="h-96" /> : <SupplierBillNotFound />
  }
  const b = bill
  const draft = b.status === 'draft'
  const name = `${b.number}（${b.billingMonth}）`
  const basic = (
    <div className="space-y-4">
      <BasicInfo bill={b} />
      <Lines bill={b} />
      {!draft && <Payments bill={b} />}
      <Other bill={b} />
    </div>
  )

  return (
    <PageContainer
      title={`${b.purchaseOrder?.name ?? b.number} ${b.billingMonth}`}
      back="/supplier-bills"
      description={`${b.number} · ${partnerLabel(b.partner)}`}
      extra={
        <>
          {draft && can('purchase:edit') && (
            <>
              <ConfirmButton
                variant="outline"
                danger
                title={t('supplierBill.deleteConfirm', { name })}
                onConfirm={async () => {
                  await remove.mutateAsync(b)
                  await navigate({ to: '/supplier-bills' })
                }}
              >
                <Trash2Icon className="text-destructive" />
                {t('common.delete')}
              </ConfirmButton>
              <Button asChild variant="outline">
                <Link to="/supplier-bills/$id/edit" params={{ id }}>
                  <PencilIcon />
                  {t('common.edit')}
                </Link>
              </Button>
            </>
          )}
          {draft && can('payable:edit') && (
            <ConfirmButton
              title={t('supplierBill.confirmConfirm', { name })}
              onConfirm={() => confirm.mutateAsync(b)}
            >
              <CheckCheckIcon />
              {t('supplierBill.confirm')}
            </ConfirmButton>
          )}
          {!draft && can('payable:edit') && <ReopenSupplierBill bill={b} />}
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
            <TabsTrigger value="basic">{t('supplierBill.tabs.basic')}</TabsTrigger>
            <TabsTrigger value="history">{t('system.audit.history')}</TabsTrigger>
          </TabsList>
          <TabsContent value="basic">{basic}</TabsContent>
          <TabsContent value="history">
            <History bill={b} />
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

function BasicInfo({ bill: b }: { bill: SupplierBill }) {
  const { t } = useTranslation()
  const { f, statusMap, roundingLabel } = useSupplierBillLabels()
  const items: DescriptionItem[] = [
    { label: f.number, value: b.number },
    { label: f.status, value: <EnumTag value={b.status} map={statusMap} /> },
    {
      label: f.purchaseOrder,
      value: b.purchaseOrder ? (
        <Link
          to="/purchase-orders/$id"
          params={{ id: b.purchaseOrderId }}
          className="text-primary hover:underline"
        >
          {b.purchaseOrder.code} {b.purchaseOrder.name}
        </Link>
      ) : (
        '-'
      ),
    },
    {
      label: f.partner,
      value: b.partner ? (
        <Link
          to="/partners/$id"
          params={{ id: b.partnerId }}
          className="text-primary hover:underline"
        >
          {partnerLabel(b.partner)}
        </Link>
      ) : (
        '-'
      ),
    },
    {
      label: f.partnerInvoiceNumber,
      value: b.partnerInvoiceNumber ?? (
        <span className="text-warning">{t('supplierBill.notRegistered')}</span>
      ),
    },
    { label: f.dept, value: b.dept ? `${b.dept.name}${b.owner ? ` / ${b.owner.name}` : ''}` : '-' },
    { label: f.billingMonth, value: b.billingMonth },
    { label: f.billDate, value: b.billDate },
    { label: f.supplierInvoiceNo, value: b.supplierInvoiceNo ?? '-' },
    { label: f.dueDate, value: b.dueDate },
    { label: f.taxRounding, value: roundingLabel(b.taxRounding as TaxRounding) },
    {
      label: f.total,
      value: <Amount value={b.total} currency={b.currency} className="text-lg font-semibold" />,
    },
  ]
  return (
    <SectionCard title={t('supplierBill.sections.basic')}>
      <Descriptions items={items} columns={2} />
    </SectionCard>
  )
}

/** 明細と合計：金額・精算額・消費税は后台で計算した値 */
function Lines({ bill: b }: { bill: SupplierBill }) {
  const { t } = useTranslation()
  const { formatAmount } = useLocale()
  const { lf, taxLabel } = useInvoiceLabels()
  const { f } = useSupplierBillLabels()
  const { unitLabel } = useOrderLabels()
  // 精算の表示：「稼働 185h（140〜180h）」と精算額（符号付き）
  const settlement = (l: SupplierBillLine) => {
    if (l.lowerHours == null) return null
    if (l.workHours == null) return t('invoice.settlementPending')
    return t('invoice.settlementText', {
      hours: l.workHours,
      lower: l.lowerHours,
      upper: l.upperHours ?? '',
    })
  }
  const signed = (v: string) =>
    `${v.startsWith('-') ? '−' : '+'}${formatAmount(v.replace('-', ''), { currency: b.currency })}`
  const columns: DataTableColumnDef<SupplierBillLine>[] = [
    {
      accessorKey: 'item',
      header: lf.item,
      meta: { title: lf.item, mobile: 'title' },
      cell: ({ row }) => (
        <span>
          {row.original.item}
          {row.original.employee && (
            <span className="text-muted-foreground">（{row.original.employee.name}）</span>
          )}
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
          <Amount value={row.original.unitPrice} currency={b.currency} />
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
      cell: ({ row }) => <Amount value={row.original.amount} currency={b.currency} />,
    },
    {
      id: 'settlement',
      header: lf.settlement,
      meta: { title: lf.settlement },
      cell: ({ row }) => {
        const text = settlement(row.original)
        if (!text) return '-'
        const amount = row.original.settlementAmount
        return (
          <span className="whitespace-nowrap">
            {text}
            {amount != null && Number(amount) !== 0 && (
              <span className="block text-xs">{signed(amount)}</span>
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
    <SectionCard title={t('supplierBill.sections.lines')} testId="supplier-bill-lines">
      <DataTable columns={columns} data={b.lines} />
      <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto] md:items-start">
        <table className="w-full max-w-md text-sm">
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
            {b.taxes.map((x) => (
              <tr key={x.taxCategory} className="border-b last:border-0">
                <td className="py-1">{taxRowLabel(x.taxCategory, x.rate)}</td>
                <td className="py-1 text-right tabular-nums">
                  <Amount value={x.base} currency={b.currency} />
                </td>
                <td className="py-1 text-right tabular-nums">
                  {x.taxCategory === 'exempt' ? (
                    '—'
                  ) : (
                    <Amount value={x.tax} currency={b.currency} />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl
          className="grid min-w-64 grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm"
          data-testid="supplier-bill-totals"
        >
          <dt className="text-muted-foreground">{f.subtotal}</dt>
          <dd className="text-right tabular-nums">
            <Amount value={b.subtotal} currency={b.currency} />
          </dd>
          <dt className="text-muted-foreground">{f.tax}</dt>
          <dd className="text-right tabular-nums">
            <Amount value={b.tax} currency={b.currency} />
          </dd>
          <dt className="border-t pt-1 font-medium">{f.total}</dt>
          <dd className="border-t pt-1 text-right text-base font-semibold tabular-nums">
            <Amount value={b.total} currency={b.currency} />
          </dd>
        </dl>
      </div>
    </SectionCard>
  )
}

/** 支払：確定した仕入の支払状況と支払の一覧（支払の編集は経理） */
function Payments({ bill: b }: { bill: SupplierBill }) {
  const { t } = useTranslation()
  const { f, paymentStatusMap } = useSupplierBillLabels()
  const can = useAccess()
  const editable = can('payable:edit')
  const p = (k: 'paymentDate' | 'method' | 'amount' | 'fee') => t(`supplierPayment.fields.${k}`)
  const columns: DataTableColumnDef<SupplierBillPayment>[] = [
    {
      accessorKey: 'paymentDate',
      header: p('paymentDate'),
      meta: { title: p('paymentDate'), mobile: 'title' },
      cell: ({ row }) =>
        editable ? (
          <Link
            to="/supplier-payments/$id"
            params={{ id: row.original.paymentId }}
            className="font-medium text-primary hover:underline"
          >
            {row.original.paymentDate}
          </Link>
        ) : (
          row.original.paymentDate
        ),
    },
    {
      accessorKey: 'method',
      header: p('method'),
      meta: { title: p('method') },
      cell: ({ row }) => t(`payment.methods.${row.original.method}`),
    },
    {
      accessorKey: 'amount',
      header: p('amount'),
      meta: { title: p('amount'), align: 'right' },
      cell: ({ row }) => <Amount value={row.original.amount} currency={b.currency} />,
    },
    {
      accessorKey: 'fee',
      header: p('fee'),
      meta: { title: p('fee'), align: 'right' },
      cell: ({ row }) => <Amount value={row.original.fee} currency={b.currency} />,
    },
  ]
  const items: DescriptionItem[] = [
    {
      label: f.paymentStatus,
      value: b.paymentStatus ? <EnumTag value={b.paymentStatus} map={paymentStatusMap} /> : '-',
    },
    { label: f.paidAmount, value: <Amount value={b.paidAmount} currency={b.currency} /> },
    { label: f.balance, value: <Amount value={b.balance} currency={b.currency} /> },
  ]
  return (
    <SectionCard
      title={t('supplierBill.paymentsCard.title')}
      description={t('supplierBill.paymentsCard.description')}
      testId="supplier-bill-payments"
    >
      <div className="space-y-4">
        <Descriptions items={items} columns={2} />
        <DataTable
          columns={columns}
          data={b.payments}
          mobileLayout="table"
          emptyText={t('supplierBill.paymentsCard.empty')}
        />
        {editable && b.paymentStatus !== 'paid' && (
          <Button asChild variant="outline" size="sm">
            <Link to="/supplier-payments/new" search={{ partnerId: b.partnerId }}>
              <PlusIcon />
              {t('supplierBill.paymentsCard.register')}
            </Link>
          </Button>
        )}
      </div>
    </SectionCard>
  )
}

function Other({ bill: b }: { bill: SupplierBill }) {
  const { t } = useTranslation()
  const { f } = useSupplierBillLabels()
  const items: DescriptionItem[] = [
    {
      label: f.files,
      value: <FileList files={b.files} />,
      span: 2,
    },
    { label: f.note, value: <span className="whitespace-pre-wrap">{b.note ?? '-'}</span>, span: 2 },
    {
      label: f.confirmedAt,
      value: b.confirmedAt
        ? `${formatDateTime(b.confirmedAt)}${b.confirmedByName ? ` ${b.confirmedByName}` : ''}`
        : '-',
    },
    {
      label: t('common.lastUpdated'),
      value: <UpdatedInfo at={b.updatedAt} by={b.updatedByName} />,
    },
  ]
  return (
    <SectionCard title={t('supplierBill.sections.other')}>
      <Descriptions items={items} columns={2} />
    </SectionCard>
  )
}

/** 修改历史：字段名・状態・端数処理の表示を現在の言語に */
function History({ bill }: { bill: SupplierBill }) {
  const { f, statusMap, roundingLabel } = useSupplierBillLabels()
  const labels: ChangeLabels = {
    fields: { ...f, fileIds: f.files },
    value: (field, value) => {
      if (typeof value !== 'string') return undefined
      if (field === 'status')
        return statusMap[value.toLowerCase() as SupplierBillStatus]?.label as string | undefined
      if (field === 'taxRounding') return roundingLabel(value.toLowerCase() as TaxRounding)
      return undefined
    },
  }
  return (
    <Card>
      <CardContent>
        <ChangeHistory entityType="supplierBill" entityId={bill.id} labels={labels} />
      </CardContent>
    </Card>
  )
}
