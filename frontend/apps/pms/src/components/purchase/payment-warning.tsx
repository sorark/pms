import { TriangleAlertIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { PaymentWarning } from '@/types/purchase'

/** 支払条件の警告（下請法・フリーランス法の 60 日）。保存・承認はできる */
export function PaymentWarningAlert({ warning }: { warning?: PaymentWarning | null }) {
  const { t } = useTranslation()
  if (!warning) return null
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm"
    >
      <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
      {t(`purchase.paymentWarnings.${warning}`)}
    </p>
  )
}
