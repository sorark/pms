import { useTranslation } from 'react-i18next'
import type { StatusMap } from '@sorark/raku/pro'
import {
  isTranslatedCode,
  PAYROLL_STATUSES,
  type PayrollStatus,
  type PayslipLineItem,
} from '@/types/payroll'

const STATUS_COLORS = { draft: 'warning', confirmed: 'success' } as const

/** 給与計算の表示用ラベル */
export function usePayrollLabels() {
  const { t } = useTranslation()
  const statusMap = Object.fromEntries(
    PAYROLL_STATUSES.map((k) => [
      k,
      { label: t(`payroll.statuses.${k}`), color: STATUS_COLORS[k] },
    ]),
  ) as StatusMap<PayrollStatus>
  /** 明細行の名称：計算の行は翻訳、手当・その他は登録された名称 */
  const lineName = (l: Pick<PayslipLineItem, 'code' | 'name'>) =>
    isTranslatedCode(l.code) ? t(`payroll.lines.${l.code}`) : l.name
  /** 警告の文言（未知のコードはそのまま） */
  const warningText = (code: string) =>
    t(`payroll.warnings.${code}`, { defaultValue: code }) as string
  return { statusMap, lineName, warningText }
}
