import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect } from 'react'
import { ExternalLinkIcon, PencilIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Amount, Descriptions, ModalForm, type DescriptionItem } from '@sorark/raku/pro'
import type { ApprovalDetail } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@sorark/raku/ui/table'
import { orderHooks, useOrderActions } from '@/services/orders'
import type { OrderPayload } from '@/types/order'
import { partnerLabel } from '@/types/partner'
import { projectLabel } from '@/types/project'
import { useOrderLabels } from './use-order-labels'

const payloadOf = (detail: ApprovalDetail) => detail.payload as unknown as OrderPayload
const active = (detail: ApprovalDetail) =>
  detail.request.status === 'pending' || detail.request.status === 'returned'

/** 承認画面：申請された受注の内容（受注の現在の内容。申請後に変わっていれば注意を表示） */
export function OrderApprovalDetail({ detail }: { detail: ApprovalDetail }) {
  const { t } = useTranslation()
  const { f, lf, typeMap, periodLabel, unitLabel } = useOrderLabels()
  const p = payloadOf(detail)
  const { data: order, isPending } = orderHooks.useDetail(p.orderId)
  // 承認・差し戻し・取下げで受注の状態が変わるので、受注の一覧・詳細も読み直す
  const qc = useQueryClient()
  const status = detail.request.status
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: orderHooks.keys.all })
  }, [qc, status])
  if (isPending) return <Skeleton className="h-40" />
  if (!order || (active(detail) && order.status !== 'prospect'))
    return <p className="text-sm text-muted-foreground">{t('order.approval.notProspect')}</p>
  const c = order.currency
  const items: DescriptionItem[] = [
    { label: f.number, value: order.number },
    { label: f.partner, value: partnerLabel(order.partner) },
    { label: f.title, value: order.title },
    { label: f.project, value: projectLabel(order.project) },
    { label: f.contractType, value: typeMap[order.contractType].label },
    { label: f.period, value: periodLabel(order.startDate, order.endDate) },
    {
      label: f.amount,
      value: <Amount value={order.amount} currency={c} className="font-semibold" />,
    },
  ]
  return (
    <div className="space-y-4" data-testid="order-approval-detail">
      {active(detail) && order.version !== p.orderVersion && (
        <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          {t('order.approval.changed')}
        </p>
      )}
      <Descriptions items={items} columns={2} />
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{lf.item}</TableHead>
              <TableHead className="text-right">{lf.unitPrice}</TableHead>
              <TableHead className="text-right">{lf.quantity}</TableHead>
              <TableHead className="text-right">{lf.amount}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {order.lines.map((l) => (
              <TableRow key={l.id}>
                <TableCell>
                  {l.item}
                  {l.employee && (
                    <span className="text-muted-foreground">（{l.employee.name}）</span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <Amount value={l.unitPrice} currency={c} />
                </TableCell>
                <TableCell className="text-right">
                  {l.quantity} {unitLabel(l.unit)}
                </TableCell>
                <TableCell className="text-right">
                  <Amount value={l.amount} currency={c} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Button asChild variant="outline" size="sm">
        <Link to="/orders/$id" params={{ id: order.id }}>
          <ExternalLinkIcon />
          {t('order.approval.open')}
        </Link>
      </Button>
    </div>
  )
}

/** 差し戻し後の再申請：受注の画面で修正してから、修正後の内容で申請し直す */
export function OrderApprovalResubmit({
  detail,
  open,
  onOpenChange,
  onDone,
}: {
  detail: ApprovalDetail
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { resubmit } = useOrderActions()
  const p = payloadOf(detail)
  return (
    <ModalForm
      open={open}
      onOpenChange={onOpenChange}
      title={t('approval.op.resubmit')}
      description={
        <span className="space-y-3">
          <span className="block">{detail.request.summary}</span>
          <span className="block">{t('order.approval.resubmitDescription')}</span>
          <Button asChild variant="outline" size="sm">
            <Link to="/orders/$id/edit" params={{ id: p.orderId }}>
              <PencilIcon />
              {t('order.approval.edit')}
            </Link>
          </Button>
        </span>
      }
      schema={z.object({})}
      fields={[]}
      defaultValues={{}}
      submitText={t('approval.op.resubmit')}
      onSubmit={async () => {
        await resubmit.mutateAsync({ id: detail.request.id, version: detail.request.version })
        onDone()
      }}
    />
  )
}
