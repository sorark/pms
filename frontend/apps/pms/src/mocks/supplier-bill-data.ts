import type { ApprovedHoursOf } from '@/mocks/worktime-data'
import { seeded } from '@sorark/raku/mocks'
import type { TaxCategory } from '@/types/invoice'
import type { Partner } from '@/types/partner'
import type { Purchase, PurchaseLine } from '@/types/purchase'
import type {
  SupplierBill,
  SupplierBillFormValues,
  SupplierBillLine,
  TaxRounding,
} from '@/types/supplier-bill'
import { tokyoYear } from './invoice-data'
import { lineAmount, sumAmounts } from './order-data'

const TAX_RATES: Record<TaxCategory, number> = { standard: 10, reduced: 8, exempt: 0 }
const TAX_ORDER: TaxCategory[] = ['standard', 'reduced', 'exempt']

/** 仕入番号 B{年}-連番（与后台相同：対象月の年ごと） */
export const supplierBillNumber = (no: number, month?: string | null) =>
  `B${month?.slice(0, 4) ?? tokyoYear()}-${String(no).padStart(4, '0')}`

const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}

/** 対象月に仕入れる発注明細（与后台 SupplierBillService.billable 相同）：人月・時間は期間が重なる、一式は期間の終わりが対象月 */
export function billablePurchaseLines(p: Purchase, month: string) {
  return p.lines.filter((l) => {
    const start = l.startDate ?? p.startDate
    const end = l.endDate ?? p.endDate
    if (l.unit === 'lot') return end.slice(0, 7) === month
    return start <= monthEnd(month) && end >= `${month}-01`
  })
}

/** 支払予定日：発注の支払条件（空は発注先、既定 翌月末）。与后台 SupplierBillService.dueDate 相同 */
export function billDueDate(p: Purchase, partner: Partner | undefined, month: string) {
  const own = p.paymentMonth != null && p.paymentDay != null
  const months = own ? p.paymentMonth! : (partner?.paymentMonth ?? 1)
  const day = own ? p.paymentDay! : (partner?.paymentDay ?? 31)
  const [y, m] = month.split('-').map(Number)
  const due = new Date(Date.UTC(y, m - 1 + months, 1))
  const ym = `${due.getUTCFullYear()}-${String(due.getUTCMonth() + 1).padStart(2, '0')}`
  return `${ym}-${String(Math.min(day, Number(monthEnd(ym).slice(8)))).padStart(2, '0')}`
}

const round = (v: number, r: TaxRounding) =>
  r === 'up' ? Math.ceil(v - 1e-9) : r === 'half_up' ? Math.round(v) : Math.trunc(v + 1e-9)

/** 精算額（切り捨て）。超過は正、控除は負、未入力は null */
function settlementOf(hours: string | null, terms: PurchaseLine) {
  if (hours == null) return null
  const h = Number(hours)
  const upper = Number(terms.upperHours)
  const lower = Number(terms.lowerHours)
  if (h > upper) return lineAmount(terms.excessRate!, (h - upper).toFixed(2))
  if (h < lower) {
    const v = lineAmount(terms.deductionRate!, (lower - h).toFixed(2))
    return v === '0' ? '0' : `-${v}`
  }
  return '0'
}

/** 税区分ごとの税抜額と消費税（合計してから一回だけ端数処理） */
export function billTaxes(lines: SupplierBillLine[], rounding: TaxRounding) {
  return TAX_ORDER.filter((c) => lines.some((l) => l.taxCategory === c)).map((c) => {
    const base = Number(
      sumAmounts(
        lines
          .filter((l) => l.taxCategory === c)
          .flatMap((l) => [l.amount, l.settlementAmount ?? '0']),
      ),
    )
    return {
      taxCategory: c,
      rate: TAX_RATES[c],
      base: String(base),
      tax: String(round((base * TAX_RATES[c]) / 100, rounding)),
    }
  })
}

const plain = (v: string | null | undefined) => (v == null || v === '' ? null : String(Number(v)))

/** 请求 → 仕入の明細・金額（要員・精算条件は発注明細から写す）。検査は handlers 側 */
export function computeBill(
  p: Purchase,
  d: Pick<SupplierBillFormValues, 'lines' | 'taxRounding'>,
  newId: () => string,
  current?: SupplierBill,
) {
  const ids = new Set(current?.lines.map((l) => l.id) ?? [])
  const used = new Set<string>()
  const lines: SupplierBillLine[] = d.lines.map((l) => {
    const source = l.purchaseLineId ? p.lines.find((x) => x.id === l.purchaseLineId) : undefined
    const range = source?.settlement === 'range'
    const hours = range ? plain(l.workHours) : null
    const keep = l.id && ids.has(l.id) && !used.has(l.id)
    if (keep) used.add(l.id!)
    return {
      id: keep ? l.id! : newId(),
      purchaseLineId: l.purchaseLineId ?? null,
      item: l.item,
      employeeId: source?.employeeId ?? null,
      employee: source?.employee ?? null,
      unit: l.unit,
      unitPrice: l.unitPrice,
      quantity: String(Number(l.quantity)),
      amount: lineAmount(l.unitPrice, l.quantity),
      taxCategory: l.taxCategory,
      workHours: hours,
      lowerHours: range ? source.lowerHours : null,
      upperHours: range ? source.upperHours : null,
      excessRate: range ? source.excessRate : null,
      deductionRate: range ? source.deductionRate : null,
      settlementAmount: range ? settlementOf(hours, source) : null,
      note: l.note ?? null,
    }
  })
  const rounding = d.taxRounding ?? 'down'
  const taxes = billTaxes(lines, rounding)
  const subtotal = sumAmounts(taxes.map((x) => x.base))
  const tax = sumAmounts(taxes.map((x) => x.tax))
  return { lines, taxes, taxRounding: rounding, subtotal, tax, total: sumAmounts([subtotal, tax]) }
}

/** 発注から作成するときの明細（人月 1・時間 0・一式は発注の数量） */
export const generatedLines = (
  p: Purchase,
  month: string,
  /** 承認済みの作業時間（時間の明細の数量・上下割の稼働時間に入れる） */
  approved: ApprovedHoursOf = () => null,
): SupplierBillFormValues['lines'] =>
  billablePurchaseLines(p, month).map((l) => {
    const hours = approved(l.salesLineId, l.employeeId)
    return {
      purchaseLineId: l.id,
      item: l.item,
      unit: l.unit,
      unitPrice: l.unitPrice,
      quantity: l.unit === 'month' ? '1' : l.unit === 'hour' ? (hours ?? '0') : l.quantity,
      taxCategory: 'standard',
      workHours: l.settlement === 'range' ? hours : null,
      note: null,
    }
  })

/** 仕入の内容（金額以外の共通項目） */
export function billOf(
  no: number,
  p: Purchase,
  partner: Partner | undefined,
  month: string,
  d: Pick<SupplierBillFormValues, 'lines' | 'taxRounding'> & {
    billDate: string
    supplierInvoiceNo?: string | null
    dueDate?: string | null
    note?: string | null
  },
  newId: () => string,
): Omit<SupplierBill, keyof ReturnType<typeof seeded> | 'id' | 'version' | 'files'> {
  const computed = computeBill(p, d, newId)
  return {
    number: supplierBillNumber(no, month),
    purchaseOrderId: p.id,
    purchaseOrder: { code: p.number, name: p.title },
    partnerId: p.partnerId,
    partner: p.partner,
    partnerInvoiceNumber: partner?.invoiceNumber ?? null,
    dept: p.dept,
    owner: p.owner,
    billingMonth: month,
    billDate: d.billDate,
    supplierInvoiceNo: d.supplierInvoiceNo ?? null,
    dueDate: d.dueDate ?? billDueDate(p, partner, month),
    status: 'draft',
    currency: p.currency,
    ...computed,
    // 支払状況は响应时に支払から計算する（withPayments）
    paidAmount: '0',
    balance: computed.total,
    paymentStatus: null,
    payments: [],
    note: d.note ?? null,
    confirmedAt: null,
    confirmedByName: null,
  }
}

/** 演示数据（与后台 DemoDataInitializer.createBill 相同）：10 月分は確定、11 月分は下書き */
export function seedSupplierBills(purchases: Purchase[], partners: Partner[]): SupplierBill[] {
  const pg = purchases[0]
  const operator = purchases[1]
  let lineNo = 1
  const newId = () => `sbl-${lineNo++}`
  const bill = (
    no: number,
    p: Purchase,
    month: string,
    workHours: string | null,
    hours: string | null,
    confirmed: boolean,
  ): SupplierBill => {
    const lines = generatedLines(p, month).map((l) => ({
      ...l,
      quantity: hours && l.unit === 'hour' ? hours : l.quantity,
      workHours,
    }))
    const partner = partners.find((x) => x.id === p.partnerId)
    const base = billOf(
      no,
      p,
      partner,
      month,
      {
        lines,
        taxRounding: 'down',
        billDate: monthEnd(month),
        supplierInvoiceNo: `INV-${month.replace('-', '')}-${String(no).padStart(2, '0')}`,
      },
      newId,
    )
    return {
      ...base,
      id: `sb-${no}`,
      status: confirmed ? 'confirmed' : 'draft',
      confirmedAt: confirmed ? `${monthEnd(month)}T03:00:00Z` : null,
      files: [],
      version: confirmed ? 2 : 1,
      ...seeded(`${monthEnd(month)}T01:00:00Z`),
    }
  }
  return [
    bill(1, pg, '2026-10', '168', null, true),
    bill(2, operator, '2026-10', null, '152', true),
    bill(3, pg, '2026-11', '185.5', null, false),
    bill(4, operator, '2026-11', null, '160', false),
  ]
}
