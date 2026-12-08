import { useTranslation } from 'react-i18next'
import { useLocale } from '@sorark/raku/i18n'
import type { StatusMap } from '@sorark/raku/pro'
import {
  INVOICE_STATUSES,
  PAYMENT_FILTERS,
  PAYMENT_STATUSES,
  TAX_CATEGORIES,
  type Invoice,
  type InvoiceLine,
  type InvoiceStatus,
  type PaymentStatus,
  type TaxCategory,
} from '@/types/invoice'

const STATUS_COLORS = { draft: 'warning', issued: 'success', cancelled: 'default' } as const
const PAYMENT_COLORS = { unpaid: 'default', partial: 'warning', paid: 'success' } as const

const FIELD_KEYS = [
  'number',
  'status',
  'partner',
  'contact',
  'order',
  'customerOrderNo',
  'title',
  'billingMonth',
  'invoiceDate',
  'dueDate',
  'currency',
  'subtotal',
  'tax',
  'total',
  'lines',
  'note',
  'issuedAt',
  'cancelReason',
  'cancelledAt',
  'paidAmount',
  'balance',
  'paymentStatus',
  'deliveryStatus',
] as const

const LINE_KEYS = [
  'item',
  'unit',
  'unitPrice',
  'quantity',
  'amount',
  'taxCategory',
  'orderLine',
  'workHours',
  'settlement',
  'note',
] as const

/** 請求画面共用的显示：字段名、状態・税区分の標籤、精算の表示 */
export function useInvoiceLabels() {
  const { t } = useTranslation()
  const { formatAmount } = useLocale()
  const f = Object.fromEntries(FIELD_KEYS.map((k) => [k, t(`invoice.fields.${k}`)])) as Record<
    (typeof FIELD_KEYS)[number],
    string
  >
  const lf = Object.fromEntries(LINE_KEYS.map((k) => [k, t(`invoice.line.${k}`)])) as Record<
    (typeof LINE_KEYS)[number],
    string
  >
  const statusMap = Object.fromEntries(
    INVOICE_STATUSES.map((k) => [
      k,
      { label: t(`invoice.statuses.${k}`), color: STATUS_COLORS[k] },
    ]),
  ) as StatusMap<InvoiceStatus>
  const paymentStatusMap = Object.fromEntries(
    PAYMENT_STATUSES.map((k) => [
      k,
      { label: t(`invoice.paymentStatuses.${k}`), color: PAYMENT_COLORS[k] },
    ]),
  ) as StatusMap<PaymentStatus>
  const paymentFilterOptions = PAYMENT_FILTERS.map((k) => ({
    value: k,
    label: t(`invoice.paymentFilters.${k}`),
  }))
  const taxLabel = (c: TaxCategory) => t(`invoice.taxCategories.${c}`)
  const taxOptions = TAX_CATEGORIES.map((c) => ({ value: c, label: taxLabel(c) }))
  /** 精算の表示：「稼働 185h（140〜180h）」。稼働時間未入力は「稼働時間未入力」、精算なしは null */
  const settlementText = (l: InvoiceLine) => {
    if (l.lowerHours == null) return null
    if (l.workHours == null) return t('invoice.settlementPending')
    return t('invoice.settlementText', {
      hours: l.workHours,
      lower: l.lowerHours,
      upper: l.upperHours ?? '',
    })
  }
  /** 精算額（符号付き）：+25,000 / −50,000 */
  const signedAmount = (v: string | null | undefined, currency: Invoice['currency']) =>
    v == null
      ? ''
      : `${v.startsWith('-') ? '−' : '+'}${formatAmount(v.replace('-', ''), { currency })}`
  return {
    f,
    lf,
    statusMap,
    paymentStatusMap,
    paymentFilterOptions,
    taxLabel,
    taxOptions,
    settlementText,
    signedAmount,
  }
}
