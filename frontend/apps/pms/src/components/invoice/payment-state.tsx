import { useTranslation } from 'react-i18next'
import { EnumTag, StatusTag } from '@sorark/raku/pro'
import type { Invoice } from '@/types/invoice'
import { useInvoiceLabels } from './use-invoice-labels'

/** 入金状況のタグ（確定した請求書のみ）。期限超過は併せて表示 */
export function PaymentState({ invoice }: { invoice: Pick<Invoice, 'paymentStatus' | 'overdue'> }) {
  const { t } = useTranslation()
  const { paymentStatusMap } = useInvoiceLabels()
  if (!invoice.paymentStatus) return <span className="text-muted-foreground">-</span>
  return (
    <span className="inline-flex flex-wrap gap-1">
      <EnumTag value={invoice.paymentStatus} map={paymentStatusMap} />
      {invoice.overdue && <StatusTag color="error">{t('invoice.overdue')}</StatusTag>}
    </span>
  )
}
