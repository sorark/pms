import { useTranslation } from 'react-i18next'
import type { StatusMap } from '@sorark/raku/pro'
import {
  PROJECT_STATUSES,
  PROJECT_TYPES,
  type ProjectStatus,
  type ProjectType,
} from '@/types/project'

const STATUS_COLORS = {
  proposal: 'warning',
  active: 'primary',
  completed: 'success',
  lost: 'default',
} as const
const TYPE_COLORS = {
  ses: 'primary',
  development: 'success',
  maintenance: 'warning',
  internal: 'default',
} as const

const FIELD_KEYS = [
  'number',
  'name',
  'type',
  'status',
  'partner',
  'dept',
  'manager',
  'period',
  'startDate',
  'endDate',
  'orderCount',
  'note',
  // 修改历史（予算）
  'budgetSales',
  'budgetCost',
  'budgetHours',
  'budgetCurrency',
] as const

/** プロジェクト画面共用的显示：字段名、種別・状態の標籤与颜色 */
export function useProjectLabels() {
  const { t } = useTranslation()
  const f = Object.fromEntries(FIELD_KEYS.map((k) => [k, t(`project.fields.${k}`)])) as Record<
    (typeof FIELD_KEYS)[number],
    string
  >
  const statusMap = Object.fromEntries(
    PROJECT_STATUSES.map((k) => [
      k,
      { label: t(`project.statuses.${k}`), color: STATUS_COLORS[k] },
    ]),
  ) as StatusMap<ProjectStatus>
  const typeMap = Object.fromEntries(
    PROJECT_TYPES.map((k) => [k, { label: t(`project.types.${k}`), color: TYPE_COLORS[k] }]),
  ) as StatusMap<ProjectType>
  /** 「2026-04-01 〜」（終了日なし） */
  const periodLabel = (start: string, end?: string | null) => `${start} 〜 ${end ?? ''}`
  return { f, statusMap, typeMap, periodLabel }
}
