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
import { invoiceHooks, useInvoiceActions } from '@/services/invoices'
import type { IssuePayload } from '@/types/invoice'
import { InvoicePdfButton } from './invoice-pdf-button'
import { useInvoiceLabels } from './use-invoice-labels'
import { partnerLabel } from '@/types/partner'

const payloadOf = (detail: ApprovalDetail) => detail.payload as unknown as IssuePayload
const active = (detail: ApprovalDetail) =>
  detail.request.status === 'pending' || detail.request.status === 'returned'

/** 承認画面：申請された請求書の内容（請求書の現在の内容。申請後に変わっていれば注意を表示） */
export function InvoiceIssueDetail({ detail }: { detail: ApprovalDetail }) {
  const { t } = useTranslation()
  const { f, lf } = useInvoiceLabels()
  const p = payloadOf(detail)
  const { data: invoice, isPending } = invoiceHooks.useDetail(p.invoiceId)
  // 承認・差し戻し・取下げで請求書の状態（確定・申請状況）が変わるので、請求書の一覧・詳細も読み直す
  const qc = useQueryClient()
  const status = detail.request.status
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: invoiceHooks.keys.all })
  }, [qc, status])
  if (isPending) return <Skeleton className="h-40" />
  if (!invoice || (active(detail) && invoice.status !== 'draft'))
    return <p className="text-sm text-muted-foreground">{t('invoice.issueApproval.notDraft')}</p>
  const c = invoice.currency
  const items: DescriptionItem[] = [
    { label: f.partner, value: partnerLabel(invoice.partner) },
    { label: f.title, value: invoice.title },
    { label: f.billingMonth, value: invoice.billingMonth },
    {
      label: f.order,
      value: invoice.order ? `${invoice.order.number} ${invoice.order.title}` : '-',
    },
    { label: f.invoiceDate, value: invoice.invoiceDate },
    { label: f.dueDate, value: invoice.dueDate },
    { label: f.subtotal, value: <Amount value={invoice.subtotal} currency={c} /> },
    { label: f.tax, value: <Amount value={invoice.tax} currency={c} /> },
    {
      label: f.total,
      value: <Amount value={invoice.total} currency={c} className="font-semibold" />,
    },
  ]
  return (
    <div className="space-y-4" data-testid="invoice-issue-detail">
      {active(detail) && invoice.version !== p.invoiceVersion && (
        <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
          {t('invoice.issueApproval.changed')}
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
              <TableHead className="text-right">{lf.workHours}</TableHead>
              <TableHead className="text-right">{lf.amount}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invoice.lines.map((l) => (
              <TableRow key={l.id}>
                <TableCell>{l.item}</TableCell>
                <TableCell className="text-right">
                  <Amount value={l.unitPrice} currency={c} />
                </TableCell>
                <TableCell className="text-right">{l.quantity}</TableCell>
                <TableCell className="text-right">{l.workHours ?? '-'}</TableCell>
                <TableCell className="text-right">
                  <Amount value={l.amount} currency={c} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/invoices/$id" params={{ id: invoice.id }}>
            <ExternalLinkIcon />
            {t('invoice.issueApproval.open')}
          </Link>
        </Button>
        <InvoicePdfButton invoice={invoice} size="sm" />
      </div>
    </div>
  )
}

/** 差し戻し後の再申請：請求書の画面で修正してから、修正後の内容で申請し直す */
export function InvoiceIssueResubmit({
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
  const { resubmitIssue } = useInvoiceActions()
  const p = payloadOf(detail)
  return (
    <ModalForm
      open={open}
      onOpenChange={onOpenChange}
      title={t('approval.op.resubmit')}
      description={
        <span className="space-y-3">
          <span className="block">{detail.request.summary}</span>
          <span className="block">{t('invoice.issueApproval.resubmitDescription')}</span>
          <Button asChild variant="outline" size="sm">
            <Link to="/invoices/$id/edit" params={{ id: p.invoiceId }}>
              <PencilIcon />
              {t('invoice.issueApproval.editInvoice')}
            </Link>
          </Button>
        </span>
      }
      schema={z.object({})}
      fields={[]}
      defaultValues={{}}
      submitText={t('approval.op.resubmit')}
      onSubmit={async () => {
        await resubmitIssue.mutateAsync({ id: detail.request.id, version: detail.request.version })
        onDone()
      }}
    />
  )
}
