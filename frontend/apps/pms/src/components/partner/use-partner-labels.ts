import { useTranslation } from 'react-i18next'
import type { Option, StatusMap } from '@sorark/raku/pro'
import {
  LAST_DAY,
  PARTNER_STATUSES,
  PARTNER_TYPES,
  PAYMENT_MONTHS,
  TRANSFER_FEE_BEARERS,
  type Partner,
  type PartnerStatus,
  type PartnerType,
} from '@/types/partner'

const STATUS_COLORS = { active: 'success', stopped: 'default' } as const
const TYPE_COLORS = { customer: 'primary', supplier: 'warning' } as const

const FIELD_KEYS = [
  'code',
  'name',
  'nameKana',
  'shortName',
  'nameEn',
  'shortNameEn',
  'type',
  'representative',
  'corporateNumber',
  'invoiceNumber',
  'postalCode',
  'address',
  'phone',
  'fax',
  'url',
  'closingDay',
  'paymentMonth',
  'paymentDay',
  'paymentTerms',
  'transferFeeBearer',
  'owner',
  'status',
  'note',
] as const

/** 取引先画面共用的显示：字段名、区分 / 状態の標籤与颜色、支払条件 */
export function usePartnerLabels() {
  const { t } = useTranslation()
  const f = Object.fromEntries(FIELD_KEYS.map((k) => [k, t(`partner.fields.${k}`)])) as Record<
    (typeof FIELD_KEYS)[number],
    string
  >
  const statusMap = Object.fromEntries(
    PARTNER_STATUSES.map((k) => [
      k,
      { label: t(`partner.statuses.${k}`), color: STATUS_COLORS[k] },
    ]),
  ) as StatusMap<PartnerStatus>
  const typeMap = Object.fromEntries(
    PARTNER_TYPES.map((k) => [k, { label: t(`partner.types.${k}`), color: TYPE_COLORS[k] }]),
  ) as StatusMap<PartnerType>
  /** 取引先の区分（顧客・協力会社）。両方の場合は 2 つ */
  const typesOf = (p: Pick<Partner, 'customer' | 'supplier'>) =>
    PARTNER_TYPES.filter((k) => (k === 'customer' ? p.customer : p.supplier))

  const dayLabel = (d: number) =>
    d === LAST_DAY ? t('partner.lastDay') : t('partner.day', { day: d })
  const monthLabel = (m: number) => t(`partner.months.m${m as 0 | 1 | 2 | 3}`)
  /** 1〜30 日と末日 */
  const dayOptions: Option[] = Array.from({ length: LAST_DAY }, (_, i) => ({
    value: String(i + 1),
    label: dayLabel(i + 1),
  }))
  const monthOptions: Option[] = PAYMENT_MONTHS.map((m) => ({
    value: String(m),
    label: monthLabel(m),
  }))
  /** 「末日締め 翌月末日払い」形式。未設定は null */
  const termsLabel = (p: Pick<Partner, 'closingDay' | 'paymentMonth' | 'paymentDay'>) =>
    p.closingDay != null && p.paymentMonth != null && p.paymentDay != null
      ? t('partner.terms', {
          closing: dayLabel(p.closingDay),
          month: monthLabel(p.paymentMonth),
          payment: dayLabel(p.paymentDay),
        })
      : null

  const feeBearerOptions: Option[] = TRANSFER_FEE_BEARERS.map((k) => ({
    value: k,
    label: t(`partner.feeBearers.${k}`),
  }))

  return {
    f,
    feeBearerOptions,
    statusMap,
    typeMap,
    typesOf,
    dayLabel,
    monthLabel,
    dayOptions,
    monthOptions,
    termsLabel,
  }
}
