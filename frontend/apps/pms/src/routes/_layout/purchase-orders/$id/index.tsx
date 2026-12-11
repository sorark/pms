import { createFileRoute, Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import {
  DownloadIcon,
  FileClockIcon,
  FileIcon,
  PencilIcon,
  StampIcon,
  Trash2Icon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { filesApi, formatFileSize, requirePermission, useAccess } from '@sorark/raku/core'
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
import { Deliveries } from '@/components/delivery/deliveries'
import { useOrderLabels } from '@/components/order/use-order-labels'
import { usePartnerLabels } from '@/components/partner/use-partner-labels'
import { PaymentWarningAlert } from '@/components/purchase/payment-warning'
import { PurchasePdfButton } from '@/components/purchase/purchase-approval'
import { PurchaseNotFound } from '@/components/purchase/purchase-not-found'
import { rateText, usePurchaseLabels } from '@/components/purchase/use-purchase-labels'
import { purchaseHooks, usePurchaseActions } from '@/services/purchase-orders'
import type { ContractType } from '@/types/order'
import { partnerLabel } from '@/types/partner'
import {
  APPROVED_PURCHASE,
  type Purchase,
  type PurchaseLine,
  type PurchaseStatus,
} from '@/types/purchase'

const TABS = ['basic', 'history'] as const

const searchSchema = z.object({
  tab: z.enum(TABS).optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/purchase-orders/$id/')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('purchase:view'),
  component: PurchaseDetailPage,
})

function PurchaseDetailPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const { tab = 'basic' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: purchase, isPending } = purchaseHooks.useDetail(id)
  const remove = purchaseHooks.useRemove()
  const { submit } = usePurchaseActions()
  const can = useAccess()
  const canViewHistory = can(SYSTEM_PERMISSIONS.auditView)
  const activeTab = tab === 'history' && !canViewHistory ? 'basic' : tab

  if (!purchase) {
    return isPending ? <Skeleton className="h-96" /> : <PurchaseNotFound />
  }
  const p = purchase
  const approval = p.approval
  const draft = p.status === 'draft'
  const approved = APPROVED_PURCHASE.includes(p.status)
  const canEdit = can('purchase:edit')
  const basic = (
    <div className="space-y-4">
      <PaymentWarningAlert warning={p.paymentWarning} />
      <BasicInfo purchase={p} />
      <Lines purchase={p} />
      {p.status !== 'draft' && p.orderedAt && (
        <Deliveries
          target={{
            resource: 'purchase-orders',
            id: p.id,
            number: p.number,
            sendable: approved,
            permission: 'purchase:edit',
          }}
          description={t('purchase.delivery.description')}
          testId="purchase-deliveries"
        />
      )}
      <Other purchase={p} />
    </div>
  )

  return (
    <PageContainer
      title={p.title}
      back="/purchase-orders"
      description={`${p.number} · ${partnerLabel(p.partner)}`}
      extra={
        <>
          <PurchasePdfButton purchase={p} />
          {canEdit && !approval && (
            <ConfirmButton
              variant="outline"
              danger
              title={t('purchase.deleteConfirm', { name: p.title })}
              onConfirm={async () => {
                await remove.mutateAsync(p)
                await navigate({ to: '/purchase-orders' })
              }}
            >
              <Trash2Icon className="text-destructive" />
              {t('common.delete')}
            </ConfirmButton>
          )}
          {/* 承認待ち・取消は変更できない。差し戻されたら修正して申請画面から再申請 */}
          {canEdit && p.status !== 'cancelled' && approval?.status !== 'pending' && (
            <Button asChild variant="outline">
              <Link to="/purchase-orders/$id/edit" params={{ id }}>
                <PencilIcon />
                {t('common.edit')}
              </Link>
            </Button>
          )}
          {draft && approval && (
            <Button asChild variant={approval.status === 'returned' ? 'default' : 'outline'}>
              <Link to="/approvals/$id" params={{ id: approval.id }}>
                <FileClockIcon />
                {t(`purchase.approvalStates.${approval.status as 'pending' | 'returned'}`)}
              </Link>
            </Button>
          )}
          {draft && !approval && canEdit && (
            <ConfirmButton
              title={t('purchase.submitConfirm', { name: p.title })}
              onConfirm={() => submit.mutateAsync(p)}
            >
              <StampIcon />
              {t('purchase.submit')}
            </ConfirmButton>
          )}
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
            <TabsTrigger value="basic">{t('order.tabs.basic')}</TabsTrigger>
            <TabsTrigger value="history">{t('system.audit.history')}</TabsTrigger>
          </TabsList>
          <TabsContent value="basic">{basic}</TabsContent>
          <TabsContent value="history">
            <History purchase={p} />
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

function BasicInfo({ purchase: p }: { purchase: Purchase }) {
  const { t } = useTranslation()
  const { typeMap, periodLabel } = useOrderLabels()
  const { f, statusMap } = usePurchaseLabels()
  const { termsLabel } = usePartnerLabels()
  const basic: DescriptionItem[] = [
    { label: f.number, value: p.number },
    { label: f.status, value: <EnumTag value={p.status} map={statusMap} /> },
    {
      label: f.partner,
      value: p.partner ? (
        <Link
          to="/partners/$id"
          params={{ id: p.partnerId }}
          className="text-primary hover:underline"
        >
          {partnerLabel(p.partner)}
        </Link>
      ) : (
        '-'
      ),
    },
    { label: f.contractType, value: <EnumTag value={p.contractType} map={typeMap} /> },
    {
      label: f.salesOrder,
      value:
        p.salesOrder && p.salesOrderId ? (
          <Link
            to="/orders/$id"
            params={{ id: p.salesOrderId }}
            className="text-primary hover:underline"
          >
            {p.salesOrder.code} {p.salesOrder.name}
          </Link>
        ) : (
          '-'
        ),
    },
    {
      label: f.contact,
      value: p.contactName ?? '-',
    },
    {
      label: f.orderDate,
      value: p.orderDate
        ? p.orderedByName
          ? `${p.orderDate}（${t('purchase.orderedBy', { name: p.orderedByName })}）`
          : p.orderDate
        : t('purchase.orderDateOnApproval'),
    },
    { label: f.paymentTerms, value: termsLabel(p) ?? '-' },
  ]
  const period: DescriptionItem[] = [
    { label: f.period, value: periodLabel(p.startDate, p.endDate), span: 2 },
    { label: f.dept, value: p.dept?.name ?? '-' },
    { label: f.owner, value: p.owner ? `${p.owner.code} ${p.owner.name}` : '-' },
    {
      label: f.amount,
      value: <Amount value={p.amount} currency={p.currency} className="text-lg font-semibold" />,
      span: 2,
    },
  ]
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title={t('order.sections.basic')}>
        <Descriptions items={basic} columns={2} />
      </SectionCard>
      <SectionCard title={t('order.sections.period')}>
        <Descriptions items={period} columns={2} />
      </SectionCard>
    </div>
  )
}

/** 明細：金額・粗利は后台で計算した値。粗利は対応する受注明細と単位が同じときだけ */
function Lines({ purchase: p }: { purchase: Purchase }) {
  const { t } = useTranslation()
  const { lf, unitLabel, periodLabel, settlementText } = useOrderLabels()
  const columns: DataTableColumnDef<PurchaseLine>[] = [
    {
      accessorKey: 'item',
      header: lf.item,
      meta: { title: lf.item, mobile: 'title' },
      cell: ({ row }) => (
        <span>
          {row.original.item}
          {row.original.note && (
            <span className="block text-xs text-muted-foreground">{row.original.note}</span>
          )}
        </span>
      ),
    },
    {
      id: 'employee',
      header: lf.employee,
      meta: { title: lf.employee },
      cell: ({ row }) =>
        row.original.employee ? `${row.original.employee.code} ${row.original.employee.name}` : '-',
    },
    {
      accessorKey: 'unitPrice',
      header: lf.unitPrice,
      meta: { title: lf.unitPrice, align: 'right' },
      cell: ({ row }) => (
        <span className="whitespace-nowrap">
          <Amount value={row.original.unitPrice} currency={p.currency} />
          <span className="text-xs text-muted-foreground"> / {unitLabel(row.original.unit)}</span>
        </span>
      ),
    },
    {
      accessorKey: 'quantity',
      header: lf.quantity,
      meta: { title: lf.quantity, align: 'right' },
    },
    {
      accessorKey: 'amount',
      header: lf.amount,
      meta: { title: lf.amount, align: 'right' },
      cell: ({ row }) => <Amount value={row.original.amount} currency={p.currency} />,
    },
    {
      id: 'period',
      header: lf.period,
      meta: { title: lf.period, mobile: 'hidden' },
      cell: ({ row }) =>
        row.original.startDate || row.original.endDate ? (
          <span className="whitespace-nowrap">
            {periodLabel(row.original.startDate ?? p.startDate, row.original.endDate ?? p.endDate)}
          </span>
        ) : (
          <span className="text-muted-foreground">{t('purchase.hints.lineDates')}</span>
        ),
    },
    {
      accessorKey: 'settlement',
      header: lf.settlement,
      meta: { title: lf.settlement },
      cell: ({ row }) => settlementText(row.original, p.currency),
    },
    {
      id: 'salesLine',
      header: t('purchase.line.salesUnitPrice'),
      meta: { title: t('purchase.line.salesUnitPrice'), align: 'right' },
      cell: ({ row }) =>
        row.original.salesLine ? (
          <span className="whitespace-nowrap">
            <Amount value={row.original.salesLine.unitPrice} currency={p.currency} />
            <span className="block text-xs text-muted-foreground">
              {row.original.salesLine.item}
            </span>
          </span>
        ) : (
          '-'
        ),
    },
    {
      id: 'margin',
      header: t('purchase.line.margin'),
      meta: { title: t('purchase.line.margin'), align: 'right' },
      cell: ({ row }) =>
        row.original.margin == null ? (
          '-'
        ) : (
          <span className="whitespace-nowrap" data-testid="line-margin">
            <Amount value={row.original.margin} currency={p.currency} />
            <span className="block text-xs text-muted-foreground">
              {rateText(row.original.marginRate)}
            </span>
          </span>
        ),
    },
  ]
  return (
    <SectionCard
      title={t('order.sections.lines')}
      description={
        <>
          {t('purchase.fields.amount')}: <Amount value={p.amount} currency={p.currency} />
        </>
      }
      testId="purchase-lines"
    >
      <DataTable columns={columns} data={p.lines} />
    </SectionCard>
  )
}

function Other({ purchase: p }: { purchase: Purchase }) {
  const { t } = useTranslation()
  const { f } = usePurchaseLabels()
  const items: DescriptionItem[] = [
    {
      label: f.files,
      span: 2,
      value: p.files.length ? (
        <ul className="space-y-1">
          {p.files.map((file) => (
            <li key={file.id} className="flex items-center gap-2 text-sm">
              <FileIcon className="size-4 text-muted-foreground" />
              <span className="truncate">{file.name}</span>
              <span className="text-xs text-muted-foreground">{formatFileSize(file.size)}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t('upload.download', { name: file.name })}
                onClick={() => filesApi.download(file.id, file.name)}
              >
                <DownloadIcon />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        '-'
      ),
    },
    {
      label: f.note,
      value: <span className="whitespace-pre-wrap">{p.note ?? '-'}</span>,
      span: 2,
    },
    {
      label: t('common.lastUpdated'),
      value: <UpdatedInfo at={p.updatedAt} by={p.updatedByName} />,
    },
  ]
  return (
    <SectionCard title={t('order.sections.other')}>
      <Descriptions items={items} columns={2} />
    </SectionCard>
  )
}

/** 修改历史：字段名、状態・契約形態の表示を現在の言語に */
function History({ purchase }: { purchase: Purchase }) {
  const { typeMap } = useOrderLabels()
  const { f, statusMap } = usePurchaseLabels()
  const labels: ChangeLabels = {
    fields: {
      ...f,
      partnerId: f.partner,
      contactId: f.contact,
      salesOrderId: f.salesOrder,
      deptId: f.dept,
      ownerId: f.owner,
      fileIds: f.files,
    },
    value: (field, value) => {
      if (field === 'status' && typeof value === 'string')
        return statusMap[value.toLowerCase() as PurchaseStatus]?.label as string | undefined
      if (field === 'contractType' && typeof value === 'string')
        return typeMap[value.toLowerCase() as ContractType]?.label as string | undefined
      return undefined
    },
  }
  return (
    <Card>
      <CardContent>
        <ChangeHistory entityType="purchase" entityId={purchase.id} labels={labels} />
      </CardContent>
    </Card>
  )
}
