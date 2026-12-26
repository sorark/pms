import { createFileRoute, Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import {
  DownloadIcon,
  FileClockIcon,
  FileIcon,
  PencilIcon,
  RefreshCwIcon,
  StampIcon,
  Trash2Icon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { filesApi, formatFileSize, requirePermission, useAccess } from '@sorark/raku/core'
import {
  Access,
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
import { OrderInvoices } from '@/components/invoice/order-invoices'
import { OrderNotFound } from '@/components/order/order-not-found'
import { OrderPurchases } from '@/components/purchase/order-purchases'
import { OrderWorkActuals } from '@/components/worktime/order-work-actuals'
import { useOrderLabels } from '@/components/order/use-order-labels'
import { orderHooks, useOrderActions } from '@/services/orders'
import type { ContractType, Order, OrderLine, OrderStatus } from '@/types/order'
import { partnerLabel } from '@/types/partner'
import { projectLabel } from '@/types/project'

const TABS = ['basic', 'history'] as const

const searchSchema = z.object({
  tab: z.enum(TABS).optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/orders/$id/')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('order:view'),
  component: OrderDetailPage,
})

function OrderDetailPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const { tab = 'basic' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: order, isPending } = orderHooks.useDetail(id)
  const remove = orderHooks.useRemove()
  const { submit } = useOrderActions()
  const can = useAccess()
  const canViewHistory = can(SYSTEM_PERMISSIONS.auditView)
  const activeTab = tab === 'history' && !canViewHistory ? 'basic' : tab

  if (!order) {
    return isPending ? <Skeleton className="h-96" /> : <OrderNotFound />
  }
  const o = order
  const approval = o.approval
  const prospect = o.status === 'prospect'
  const basic = (
    <div className="space-y-4">
      <BasicInfo order={o} />
      <Lines order={o} />
      <Access permission="invoice:view">
        <OrderInvoices order={o} />
      </Access>
      <Access permission="purchase:view">
        <OrderPurchases order={o} />
      </Access>
      <OrderWorkActuals order={o} />
      <Other order={o} />
    </div>
  )

  return (
    <PageContainer
      title={o.title}
      back="/orders"
      description={`${o.number} · ${partnerLabel(o.partner)}`}
      extra={
        <>
          <Access permission="order:edit">
            {/* 承認申請中（承認待ち・差し戻し）は削除できない（申請を取り下げてから） */}
            {!approval && (
              <ConfirmButton
                variant="outline"
                danger
                title={t('order.deleteConfirm', { name: o.title })}
                onConfirm={async () => {
                  await remove.mutateAsync(o)
                  await navigate({ to: '/orders' })
                }}
              >
                <Trash2Icon className="text-destructive" />
                {t('common.delete')}
              </ConfirmButton>
            )}
            {/* 契約更新：この受注をコピーして次の期間の受注を登録する */}
            <Button variant="outline" asChild>
              <Link to="/orders/new" search={{ renewFrom: id }}>
                <RefreshCwIcon />
                {t('order.renewal.button')}
              </Link>
            </Button>
            {/* 承認待ちは変更できない。差し戻されたら修正して申請画面から再申請 */}
            {approval?.status !== 'pending' && (
              <Button asChild variant={prospect ? 'outline' : 'default'}>
                <Link to="/orders/$id/edit" params={{ id }}>
                  <PencilIcon />
                  {t('common.edit')}
                </Link>
              </Button>
            )}
            {prospect && !approval && (
              <ConfirmButton
                title={t('order.submitConfirm', { name: o.title })}
                onConfirm={() => submit.mutateAsync(o)}
              >
                <StampIcon />
                {t('order.submit')}
              </ConfirmButton>
            )}
          </Access>
          {/* 申請中は申請画面へ（参照のみの人にも状況を見せる） */}
          {approval && (
            <Button asChild variant={approval.status === 'returned' ? 'default' : 'outline'}>
              <Link to="/approvals/$id" params={{ id: approval.id }}>
                <FileClockIcon />
                {t(`order.approvalStates.${approval.status as 'pending' | 'returned'}`)}
              </Link>
            </Button>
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
            <History order={o} />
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

/** 基本情報・期間と担当：与表单相同的分组 */
function BasicInfo({ order: o }: { order: Order }) {
  const { t } = useTranslation()
  const { f, statusMap, typeMap, periodLabel } = useOrderLabels()
  const basic: DescriptionItem[] = [
    { label: f.number, value: o.number },
    { label: f.status, value: <EnumTag value={o.status} map={statusMap} /> },
    {
      label: f.project,
      value: o.project ? (
        <Link
          to="/projects/$id"
          params={{ id: o.projectId }}
          className="text-primary hover:underline"
        >
          {projectLabel(o.project)}
        </Link>
      ) : (
        '-'
      ),
      span: 2,
    },
    {
      label: f.partner,
      value: o.partner ? (
        <Link
          to="/partners/$id"
          params={{ id: o.partnerId }}
          className="text-primary hover:underline"
        >
          {partnerLabel(o.partner)}
        </Link>
      ) : (
        '-'
      ),
    },
    { label: f.contractType, value: <EnumTag value={o.contractType} map={typeMap} /> },
    { label: f.orderDate, value: o.orderDate ?? '-' },
    { label: f.customerOrderNo, value: o.customerOrderNo ?? '-' },
  ]
  const period: DescriptionItem[] = [
    { label: f.period, value: periodLabel(o.startDate, o.endDate), span: 2 },
    { label: f.dept, value: o.dept?.name ?? '-' },
    { label: f.owner, value: o.owner ? `${o.owner.code} ${o.owner.name}` : '-' },
    {
      label: f.amount,
      value: <Amount value={o.amount} currency={o.currency} className="text-lg font-semibold" />,
      span: 2,
    },
  ]
  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="order-basic">
      <SectionCard title={t('order.sections.basic')}>
        <Descriptions items={basic} columns={2} />
      </SectionCard>
      <SectionCard title={t('order.sections.period')}>
        <Descriptions items={period} columns={2} />
      </SectionCard>
    </div>
  )
}

/** 明細：金額は后台で計算した値（単価 × 数量、切り捨て） */
function Lines({ order: o }: { order: Order }) {
  const { t } = useTranslation()
  const { lf, unitLabel, periodLabel, settlementText } = useOrderLabels()
  const columns: DataTableColumnDef<OrderLine>[] = [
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
          <Amount value={row.original.unitPrice} currency={o.currency} />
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
      cell: ({ row }) => <Amount value={row.original.amount} currency={o.currency} />,
    },
    {
      id: 'period',
      header: lf.period,
      meta: { title: lf.period },
      cell: ({ row }) =>
        row.original.startDate || row.original.endDate ? (
          <span className="whitespace-nowrap">
            {periodLabel(row.original.startDate ?? o.startDate, row.original.endDate ?? o.endDate)}
          </span>
        ) : (
          <span className="text-muted-foreground">{t('order.hints.lineDates')}</span>
        ),
    },
    {
      accessorKey: 'settlement',
      header: lf.settlement,
      meta: { title: lf.settlement },
      cell: ({ row }) => settlementText(row.original, o.currency),
    },
  ]
  return (
    <SectionCard
      title={t('order.sections.lines')}
      description={
        <>
          {t('order.fields.amount')}: <Amount value={o.amount} currency={o.currency} />
        </>
      }
      testId="order-lines"
    >
      <DataTable columns={columns} data={o.lines} />
    </SectionCard>
  )
}

/** 添付・備考・最終更新 */
function Other({ order: o }: { order: Order }) {
  const { t } = useTranslation()
  const { f } = useOrderLabels()
  const items: DescriptionItem[] = [
    {
      label: f.files,
      span: 2,
      value: o.files.length ? (
        <ul className="space-y-1">
          {o.files.map((file) => (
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
      value: <span className="whitespace-pre-wrap">{o.note ?? '-'}</span>,
      span: 2,
    },
    {
      label: t('common.lastUpdated'),
      value: <UpdatedInfo at={o.updatedAt} by={o.updatedByName} />,
    },
  ]
  return (
    <SectionCard title={t('order.sections.other')}>
      <Descriptions items={items} columns={2} />
    </SectionCard>
  )
}

/** 修改历史：字段名、状態・契約形態の表示を現在の言語に。明細・添付は行ごとの内容 */
function History({ order }: { order: Order }) {
  const { f, statusMap, typeMap } = useOrderLabels()
  const labels: ChangeLabels = {
    fields: {
      ...f,
      projectId: f.project,
      partnerId: f.partner,
      deptId: f.dept,
      ownerId: f.owner,
      fileIds: f.files,
    },
    value: (field, value) => {
      if (field === 'status' && typeof value === 'string')
        return statusMap[value.toLowerCase() as OrderStatus]?.label as string | undefined
      if (field === 'contractType' && typeof value === 'string')
        return typeMap[value.toLowerCase() as ContractType]?.label as string | undefined
      return undefined
    },
  }
  return (
    <Card>
      <CardContent>
        <ChangeHistory entityType="order" entityId={order.id} labels={labels} />
      </CardContent>
    </Card>
  )
}
