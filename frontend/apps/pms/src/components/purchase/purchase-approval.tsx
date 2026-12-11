import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { ExternalLinkIcon, FileTextIcon, Loader2Icon, PencilIcon } from 'lucide-react'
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
import { useOrderLabels } from '@/components/order/use-order-labels'
import { usePartnerLabels } from '@/components/partner/use-partner-labels'
import { openPurchasePdf, purchaseHooks, usePurchaseActions } from '@/services/purchase-orders'
import { partnerLabel } from '@/types/partner'
import type { Purchase, PurchasePayload } from '@/types/purchase'
import { PaymentWarningAlert } from './payment-warning'
import { rateText, usePurchaseLabels } from './use-purchase-labels'

/** 注文書 PDF を新しいタブで開く（下書きは透かし入りのプレビュー） */
export function PurchasePdfButton({
  purchase,
  size,
}: {
  purchase: Pick<Purchase, 'id' | 'number'>
  size?: 'sm'
}) {
  const { t } = useTranslation()
  const [loading, setLoading] = useState(false)
  return (
    <Button
      variant="outline"
      size={size}
      disabled={loading}
      onClick={() => {
        setLoading(true)
        // 失败时请求层已提示错误
        openPurchasePdf(purchase.id, `${purchase.number}.pdf`)
          .catch(() => undefined)
          .finally(() => setLoading(false))
      }}
    >
      {loading ? <Loader2Icon className="animate-spin" /> : <FileTextIcon />}
      {t('purchase.pdfButton')}
    </Button>
  )
}

const payloadOf = (detail: ApprovalDetail) => detail.payload as unknown as PurchasePayload
const active = (detail: ApprovalDetail) =>
  detail.request.status === 'pending' || detail.request.status === 'returned'

/** 承認画面：申請された発注の内容（発注の現在の内容。申請後に変わっていれば注意を表示） */
export function PurchaseApprovalDetail({ detail }: { detail: ApprovalDetail }) {
  const { t } = useTranslation()
  const { f } = usePurchaseLabels()
  const { lf, periodLabel } = useOrderLabels()
  const { termsLabel } = usePartnerLabels()
  const p = payloadOf(detail)
  const { data: purchase, isPending } = purchaseHooks.useDetail(p.purchaseId)
  // 承認・差し戻し・取下げで発注の状態が変わるので、発注の一覧・詳細も読み直す
  const qc = useQueryClient()
  const status = detail.request.status
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: purchaseHooks.keys.all })
  }, [qc, status])
  if (isPending) return <Skeleton className="h-40" />
  if (!purchase || (active(detail) && purchase.status !== 'draft'))
    return <p className="text-sm text-muted-foreground">{t('purchase.approval.notDraft')}</p>
  const c = purchase.currency
  const items: DescriptionItem[] = [
    { label: f.number, value: purchase.number },
    { label: f.partner, value: partnerLabel(purchase.partner) },
    { label: f.title, value: purchase.title },
    {
      label: f.salesOrder,
      value: purchase.salesOrder ? `${purchase.salesOrder.code} ${purchase.salesOrder.name}` : '-',
    },
    { label: f.period, value: periodLabel(purchase.startDate, purchase.endDate) },
    { label: f.paymentTerms, value: termsLabel(purchase) ?? '-' },
    {
      label: f.amount,
      value: <Amount value={purchase.amount} currency={c} className="font-semibold" />,
    },
  ]
  return (
    <div className="space-y-4" data-testid="purchase-approval-detail">
      {active(detail) && purchase.version !== p.purchaseVersion && (
        <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          {t('purchase.approval.changed')}
        </p>
      )}
      <PaymentWarningAlert warning={purchase.paymentWarning} />
      <Descriptions items={items} columns={2} />
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{lf.item}</TableHead>
              <TableHead className="text-right">{lf.unitPrice}</TableHead>
              <TableHead className="text-right">{lf.quantity}</TableHead>
              <TableHead className="text-right">{lf.amount}</TableHead>
              <TableHead className="text-right">{t('purchase.line.margin')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {purchase.lines.map((l) => (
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
                <TableCell className="text-right">{l.quantity}</TableCell>
                <TableCell className="text-right">
                  <Amount value={l.amount} currency={c} />
                </TableCell>
                <TableCell className="text-right">
                  {l.margin == null ? (
                    '-'
                  ) : (
                    <>
                      <Amount value={l.margin} currency={c} />（{rateText(l.marginRate)}）
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/purchase-orders/$id" params={{ id: purchase.id }}>
            <ExternalLinkIcon />
            {t('purchase.approval.open')}
          </Link>
        </Button>
        <PurchasePdfButton purchase={purchase} size="sm" />
      </div>
    </div>
  )
}

/** 差し戻し後の再申請：発注の画面で修正してから、修正後の内容で申請し直す */
export function PurchaseApprovalResubmit({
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
  const { resubmit } = usePurchaseActions()
  const p = payloadOf(detail)
  return (
    <ModalForm
      open={open}
      onOpenChange={onOpenChange}
      title={t('approval.op.resubmit')}
      description={
        <span className="space-y-3">
          <span className="block">{detail.request.summary}</span>
          <span className="block">{t('purchase.approval.resubmitDescription')}</span>
          <Button asChild variant="outline" size="sm">
            <Link to="/purchase-orders/$id/edit" params={{ id: p.purchaseId }}>
              <PencilIcon />
              {t('purchase.approval.edit')}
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
