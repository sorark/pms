import { useTranslation } from 'react-i18next'
import type { StatusMap } from '@sorark/raku/pro'
import {
  LEAVE_KINDS,
  WORK_KINDS,
  WORK_CATEGORIES,
  WORK_MONTH_STATES,
  type WorkCategory,
  type WorkEntry,
  type WorkMonthState,
} from '@/types/worktime'

const STATE_COLORS = {
  open: 'default',
  pending: 'primary',
  returned: 'warning',
  approved: 'success',
} as const

const FIELD_KEYS = [
  'month',
  'date',
  'category',
  'orderLine',
  'project',
  'target',
  'startTime',
  'endTime',
  'breakMinutes',
  'hours',
  'note',
  'employee',
  'dept',
  'totalHours',
  'days',
  'status',
  'approvedBy',
  'orderHours',
  'utilization',
  'regularHours',
  'overtimeHours',
  'holidayHours',
  'leaveDays',
  'standard',
  'breaks',
  'shift',
  'leave',
] as const

/** 作業時間の画面で共用する表示：項目名・作業区分・状態・日付・時間 */
export function useWorktimeLabels() {
  const { t, i18n } = useTranslation()
  const f = Object.fromEntries(FIELD_KEYS.map((k) => [k, t(`worktime.fields.${k}`)])) as Record<
    (typeof FIELD_KEYS)[number],
    string
  >
  const stateMap = Object.fromEntries(
    WORK_MONTH_STATES.map((k) => [k, { label: t(`worktime.states.${k}`), color: STATE_COLORS[k] }]),
  ) as StatusMap<WorkMonthState>
  const categoryLabel = (c: WorkCategory) => t(`worktime.categories.${c}`)
  const categoryOptions = WORK_CATEGORIES.map((c) => ({ value: c, label: categoryLabel(c) }))
  /** 作業の区分だけ / 休暇を含む（休暇を入力できる人） */
  const workOptions = WORK_KINDS.map((c) => ({ value: c, label: categoryLabel(c) }))
  const leaveOptions = LEAVE_KINDS.map((c) => ({ value: c, label: categoryLabel(c) }))
  const dayFormat = new Intl.DateTimeFormat(i18n.language, {
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  })
  /** 12/01（月） */
  const dateLabel = (date: string) => dayFormat.format(new Date(`${date}T00:00:00`))
  /** 作業対象：受注番号 品目 / 作業区分（プロジェクト名） */
  const targetLabel = (
    e: Pick<WorkEntry, 'category' | 'orderNumber' | 'item'> & { projectName?: string | null },
  ) =>
    e.category === 'order' && e.orderNumber
      ? `${e.orderNumber} ${e.item ?? ''}`
      : e.projectName
        ? `${categoryLabel(e.category)}（${e.projectName}）`
        : categoryLabel(e.category)
  /** 8.00 → 8、7.50 → 7.5 */
  const hoursText = (h: string) => String(Number(h))
  /** 2.5 → 2.5 日 */
  const daysText = (d: string) => t('worktime.daysUnit', { count: Number(d) })
  /** シフトの表示名：名称がなければ 1 つ目「通常」、2 つ目「夜勤」、3 つ目「シフト 3」（入力欄のプレースホルダーも同じ） */
  const shiftTitle = (name: string | null | undefined, index: number) =>
    name?.trim() ||
    (index === 0
      ? t('worktime.shiftDefault0')
      : index === 1
        ? t('worktime.shiftDefault1')
        : t('worktime.shiftLabel', { n: index + 1 }))
  return {
    f,
    stateMap,
    categoryLabel,
    categoryOptions,
    workOptions,
    leaveOptions,
    dateLabel,
    targetLabel,
    hoursText,
    daysText,
    shiftTitle,
  }
}

export { isWeekend } from './work-month-rows'
