import { useTranslation } from 'react-i18next'
import type { StatusMap } from '@sorark/raku/pro'
import { PURCHASE_STATUSES, type PurchaseStatus } from '@/types/purchase'

const STATUS_COLORS = {
  draft: 'warning',
  ordered: 'primary',
  completed: 'success',
  cancelled: 'default',
} as const

/** 粗利率「60.0%」（后台で計算した値。分母が 0 のときは「-」） */
export const rateText = (rate?: string | null) => (rate == null ? '-' : `${rate}%`)

const FIELD_KEYS = [
  'number',
  'partner',
  'contact',
  'salesOrder',
  'project',
  'title',
  'contractType',
  'status',
  'orderDate',
  'period',
  'startDate',
  'endDate',
  'dept',
  'owner',
  'currency',
  'amount',
  'lines',
  'files',
  'paymentTerms',
  'closingDay',
  'paymentMonth',
  'paymentDay',
  'approval',
  'orderedBy',
  'deliveryStatus',
  'note',
] as const

/** 発注画面共用的显示：字段名、状態の標籤与颜色（契約形態・単位・精算条件は受注と共通：useOrderLabels） */
export function usePurchaseLabels() {
  const { t } = useTranslation()
  const f = Object.fromEntries(FIELD_KEYS.map((k) => [k, t(`purchase.fields.${k}`)])) as Record<
    (typeof FIELD_KEYS)[number],
    string
  >
  const statusMap = Object.fromEntries(
    PURCHASE_STATUSES.map((k) => [
      k,
      { label: t(`purchase.statuses.${k}`), color: STATUS_COLORS[k] },
    ]),
  ) as StatusMap<PurchaseStatus>
  return { f, statusMap }
}
