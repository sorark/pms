import { useTranslation } from 'react-i18next'
import type { StatusMap } from '@sorark/raku/pro'
import {
  EXPENSE_CATEGORIES,
  EXPENSE_KINDS,
  EXPENSE_STATES,
  type ExpenseCategory,
  type ExpenseKind,
  type ExpenseState,
} from '@/types/expense'
import {
  TRANSPORT_MODES,
  TRAVEL_LINE_TYPES,
  type TransportMode,
  type TravelLineType,
} from '@/types/travel-expense'

const STATE_COLORS = {
  open: 'warning',
  pending: 'primary',
  returned: 'error',
  approved: 'primary',
  confirmed: 'success',
  paid: 'default',
} as const

const FIELD_KEYS = [
  'number',
  'employee',
  'dept',
  'title',
  'status',
  'totalAmount',
  'currency',
  'period',
  'lines',
  'files',
  'note',
  'approvedAt',
  'confirmedAt',
  'paidOn',
  'kind',
] as const

const TRAVEL_LINE_KEYS = [
  'lineDate',
  'type',
  'transport',
  'fromPlace',
  'toPlace',
  'roundTrip',
  'amount',
  'unitAmount',
  'purpose',
  'note',
  'order',
  'project',
  'route',
] as const

const LINE_KEYS = [
  'expenseDate',
  'category',
  'description',
  'payee',
  'amount',
  'note',
  'order',
  'project',
] as const

/** 経費精算・旅費交通費精算の画面共用的显示：项目名、状態・区分・種類の標籤与颜色 */
export function useExpenseLabels() {
  const { t } = useTranslation()
  const f = Object.fromEntries(FIELD_KEYS.map((k) => [k, t(`expense.fields.${k}`)])) as Record<
    (typeof FIELD_KEYS)[number],
    string
  >
  const lf = Object.fromEntries(LINE_KEYS.map((k) => [k, t(`expense.line.${k}`)])) as Record<
    (typeof LINE_KEYS)[number],
    string
  >
  const stateMap = Object.fromEntries(
    EXPENSE_STATES.map((k) => [k, { label: t(`expense.states.${k}`), color: STATE_COLORS[k] }]),
  ) as StatusMap<ExpenseState>
  const categoryMap = Object.fromEntries(
    EXPENSE_CATEGORIES.map((k) => [k, { label: t(`expense.categories.${k}`) }]),
  ) as StatusMap<ExpenseCategory>
  const tl = Object.fromEntries(TRAVEL_LINE_KEYS.map((k) => [k, t(`travel.line.${k}`)])) as Record<
    (typeof TRAVEL_LINE_KEYS)[number],
    string
  >
  const kindMap = Object.fromEntries(
    EXPENSE_KINDS.map((k) => [
      k,
      { label: t(`travel.kinds.${k}`), color: k === 'travel' ? 'primary' : 'default' },
    ]),
  ) as StatusMap<ExpenseKind>
  const typeMap = Object.fromEntries(
    TRAVEL_LINE_TYPES.map((k) => [k, { label: t(`travel.types.${k}`) }]),
  ) as StatusMap<TravelLineType>
  const modeMap = Object.fromEntries(
    TRANSPORT_MODES.map((k) => [k, { label: t(`travel.modes.${k}`) }]),
  ) as StatusMap<TransportMode>
  /** 利用日の範囲「2026-11-05〜2026-11-18」（同じ日なら 1 日） */
  const periodText = (first?: string | null, last?: string | null) =>
    !first ? '-' : !last || first === last ? first : `${first}〜${last}`
  return { f, lf, tl, stateMap, categoryMap, kindMap, typeMap, modeMap, periodText }
}
