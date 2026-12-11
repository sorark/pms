import { useTranslation } from 'react-i18next'
import type { StatusMap } from '@sorark/raku/pro'
import {
  SUPPLIER_BILL_STATUSES,
  TAX_ROUNDINGS,
  type SupplierBillStatus,
  type TaxRounding,
} from '@/types/supplier-bill'

const STATUS_COLORS = { draft: 'warning', confirmed: 'success' } as const

const FIELD_KEYS = [
  'number',
  'status',
  'purchaseOrder',
  'partner',
  'partnerInvoiceNumber',
  'dept',
  'owner',
  'billingMonth',
  'billDate',
  'supplierInvoiceNo',
  'dueDate',
  'taxRounding',
  'subtotal',
  'tax',
  'total',
  'lines',
  'files',
  'note',
  'confirmedAt',
  'reopenReason',
  'paymentStatus',
  'paidAmount',
  'balance',
] as const

const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid'] as const
export type BillPaymentStatus = (typeof PAYMENT_STATUSES)[number]
const PAYMENT_COLORS = { unpaid: 'error', partial: 'warning', paid: 'success' } as const

/** 仕入画面共用的显示：字段名、状態・端数処理の標籤（明細の項目名・精算の表示は請求書と共通の useInvoiceLabels） */
export function useSupplierBillLabels() {
  const { t } = useTranslation()
  const f = Object.fromEntries(FIELD_KEYS.map((k) => [k, t(`supplierBill.fields.${k}`)])) as Record<
    (typeof FIELD_KEYS)[number],
    string
  >
  const statusMap = Object.fromEntries(
    SUPPLIER_BILL_STATUSES.map((k) => [
      k,
      { label: t(`supplierBill.statuses.${k}`), color: STATUS_COLORS[k] },
    ]),
  ) as StatusMap<SupplierBillStatus>
  const paymentStatusMap = Object.fromEntries(
    PAYMENT_STATUSES.map((k) => [
      k,
      { label: t(`supplierBill.paymentStatuses.${k}`), color: PAYMENT_COLORS[k] },
    ]),
  ) as StatusMap<BillPaymentStatus>
  const roundingLabel = (r: TaxRounding) => t(`supplierBill.taxRoundings.${r}`)
  const roundingOptions = TAX_ROUNDINGS.map((r) => ({ value: r, label: roundingLabel(r) }))
  return { f, statusMap, paymentStatusMap, roundingLabel, roundingOptions }
}
