import { useTranslation } from 'react-i18next'
import { EnumTag, StatusTag } from '@sorark/raku/pro'
import type { Invoice } from '@/types/invoice'
import { useInvoiceLabels } from './use-invoice-labels'

/** 請求書の状態のタグ。下書きで確定申請が進行中なら「承認待ち」「差し戻し」を併せて表示 */
export function InvoiceStatusTag({ invoice }: { invoice: Pick<Invoice, 'status' | 'approval'> }) {
  const { t } = useTranslation()
  const { statusMap } = useInvoiceLabels()
  const approval = invoice.approval
  return (
    <span className="inline-flex flex-wrap gap-1">
      <EnumTag value={invoice.status} map={statusMap} />
      {approval && (approval.status === 'pending' || approval.status === 'returned') && (
        <StatusTag color={approval.status === 'pending' ? 'warning' : 'error'}>
          {t(`invoice.approvalStates.${approval.status}`)}
        </StatusTag>
      )}
    </span>
  )
}
