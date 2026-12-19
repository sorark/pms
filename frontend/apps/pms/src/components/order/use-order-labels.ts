import { useTranslation } from 'react-i18next'
import { useLocale } from '@sorark/raku/i18n'
import type { StatusMap } from '@sorark/raku/pro'
import {
  CONTRACT_TYPES,
  ORDER_STATUSES,
  ORDER_UNITS,
  SETTLEMENTS,
  type ContractType,
  type Order,
  type OrderLine,
  type OrderStatus,
  type OrderUnit,
  type Settlement,
} from '@/types/order'

const STATUS_COLORS = {
  prospect: 'warning',
  ordered: 'primary',
  completed: 'success',
  lost: 'default',
  cancelled: 'default',
} as const
const TYPE_COLORS = {
  quasi_mandate: 'primary',
  contract_work: 'success',
  dispatch: 'warning',
  other: 'default',
} as const

const FIELD_KEYS = [
  'number',
  'project',
  'partner',
  'title',
  'contractType',
  'status',
  'orderDate',
  'period',
  'startDate',
  'endDate',
  'dept',
  'owner',
  'customerOrderNo',
  'currency',
  'amount',
  'lines',
  'files',
  'note',
] as const

const LINE_KEYS = [
  'item',
  'employee',
  'unit',
  'unitPrice',
  'quantity',
  'amount',
  'period',
  'startDate',
  'endDate',
  'settlement',
  'lowerHours',
  'upperHours',
  'excessRate',
  'deductionRate',
  'note',
] as const

/** 受注画面共用的显示：字段名、状態・契約形態の標籤与颜色、単位・精算条件 */
export function useOrderLabels() {
  const { t, i18n } = useTranslation()
  const { formatAmount } = useLocale()
  const f = Object.fromEntries(FIELD_KEYS.map((k) => [k, t(`order.fields.${k}`)])) as Record<
    (typeof FIELD_KEYS)[number],
    string
  >
  const lf = Object.fromEntries(LINE_KEYS.map((k) => [k, t(`order.line.${k}`)])) as Record<
    (typeof LINE_KEYS)[number],
    string
  >
  const statusMap = Object.fromEntries(
    ORDER_STATUSES.map((k) => [k, { label: t(`order.statuses.${k}`), color: STATUS_COLORS[k] }]),
  ) as StatusMap<OrderStatus>
  const typeMap = Object.fromEntries(
    CONTRACT_TYPES.map((k) => [k, { label: t(`order.contractTypes.${k}`), color: TYPE_COLORS[k] }]),
  ) as StatusMap<ContractType>
  const unitLabel = (u: OrderUnit) => t(`order.units.${u}`)
  const settlementLabel = (s: Settlement) => t(`order.settlements.${s}`)
  const unitOptions = ORDER_UNITS.map((u) => ({ value: u, label: unitLabel(u) }))
  const settlementOptions = SETTLEMENTS.map((s) => ({ value: s, label: settlementLabel(s) }))
  /** 「2026-04-01 〜 2027-03-31」 */
  const periodLabel = (start?: string | null, end?: string | null) =>
    start || end ? `${start ?? ''} 〜 ${end ?? ''}` : '-'
  /** 精算条件の表示：「精算なし」または「140〜180h（超過 5,000／控除 5,700）」 */
  const settlementText = (l: OrderLine, currency: Order['currency']) =>
    l.settlement === 'range'
      ? t('order.settlementText', {
          lower: l.lowerHours ?? '',
          upper: l.upperHours ?? '',
          excess: formatAmount(l.excessRate, { currency, display: 'none' }),
          deduction: formatAmount(l.deductionRate, { currency, display: 'none' }),
        })
      : settlementLabel('none')

  // 明細の「単位」「精算」欄の幅：英語は選択肢が長い（Person-month / No settlement）
  const en = i18n.language.startsWith('en')
  const unitWidth = en ? '10.5rem' : '6rem'
  const settlementWidth = en ? '10rem' : '7.5rem'

  return {
    f,
    lf,
    statusMap,
    typeMap,
    unitLabel,
    settlementLabel,
    unitOptions,
    settlementOptions,
    periodLabel,
    settlementText,
    unitWidth,
    settlementWidth,
  }
}
