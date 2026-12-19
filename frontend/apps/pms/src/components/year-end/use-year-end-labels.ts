import { useTranslation } from 'react-i18next'
import type { StatusMap } from '@sorark/raku/pro'
import {
  DISABILITIES,
  RELATIONS,
  SELF_DISABILITIES,
  WIDOW_STATUSES,
  YEAR_END_STATES,
  type YearEndState,
} from '@/types/year-end'

const STATE_COLORS = {
  open: 'default',
  pending: 'primary',
  returned: 'warning',
  confirmed: 'success',
} as const

/** 年末調整の画面で共用する表示：状態・続柄・障害者区分・寡婦等の選択肢 */
export function useYearEndLabels() {
  const { t } = useTranslation()
  const stateMap = Object.fromEntries(
    YEAR_END_STATES.map((k) => [k, { label: t(`yearEnd.states.${k}`), color: STATE_COLORS[k] }]),
  ) as StatusMap<YearEndState>
  const relationLabel = (r: (typeof RELATIONS)[number]) => t(`yearEnd.relations.${r}`)
  const disabilityLabel = (d: (typeof DISABILITIES)[number]) => t(`yearEnd.disabilities.${d}`)
  const widowLabel = (w: (typeof WIDOW_STATUSES)[number]) => t(`yearEnd.widows.${w}`)
  return {
    stateMap,
    relationLabel,
    disabilityLabel,
    widowLabel,
    relationOptions: RELATIONS.map((r) => ({ value: r, label: relationLabel(r) })),
    disabilityOptions: DISABILITIES.map((d) => ({ value: d, label: disabilityLabel(d) })),
    selfDisabilityOptions: SELF_DISABILITIES.map((d) => ({ value: d, label: disabilityLabel(d) })),
    widowOptions: WIDOW_STATUSES.map((w) => ({ value: w, label: widowLabel(w) })),
    yesNo: (v: boolean) => (v ? t('yearEnd.yes') : t('yearEnd.no')),
  }
}
