import { useTranslation } from 'react-i18next'
import type { StatusMap } from '@sorark/raku/pro'
import {
  EXPENSE_CATEGORIES,
  EXPENSE_STATES,
  type ExpenseCategory,
  type ExpenseState,
} from '@/types/expense'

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

/** 経費精算画面共用的显示：项目名、状態・区分の標籤与颜色 */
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
  /** 利用日の範囲「2026-11-05〜2026-11-18」（同じ日なら 1 日） */
  const periodText = (first?: string | null, last?: string | null) =>
    !first ? '-' : !last || first === last ? first : `${first}〜${last}`
  return { f, lf, stateMap, categoryMap, periodText }
}
