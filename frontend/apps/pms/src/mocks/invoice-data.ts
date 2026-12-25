import type { ApprovedHoursOf } from '@/mocks/worktime-data'
import { seeded } from '@sorark/raku/mocks'
import type { Company } from '@/types/company'
import type {
  Invoice,
  InvoiceFormValues,
  InvoiceLine,
  PaymentStatus,
  TaxCategory,
} from '@/types/invoice'
import type { Order, OrderLine } from '@/types/order'
import type { Payment } from '@/types/payment'
import type { Partner, PartnerContact } from '@/types/partner'
import { lineAmount, sumAmounts } from './order-data'

/** 计算に必要なデータ（db の一部。db.ts との循環参照を避けるため引数で受け取る） */
export interface InvoiceContext {
  partners: Partner[]
  contacts: PartnerContact[]
  orders: Order[]
  invoices: Invoice[]
}

const TAX_RATES: Record<TaxCategory, number> = { standard: 10, reduced: 8, exempt: 0 }
const TAX_ORDER: TaxCategory[] = ['standard', 'reduced', 'exempt']
let lineSeq = 0

export { tokyoYear } from './numbering'
import { tokyoYear } from './numbering'

/** 請求番号 S{年}-連番（与后台相同：請求日の年ごと） */
export const invoiceNumber = (no: number, date?: string | null) =>
  `S${date?.slice(0, 4) ?? tokyoYear()}-${String(no).padStart(4, '0')}`

/** 数量・時間は末尾の 0 を付けない（与后台 plain 相同） */
const plain = (v: string | null | undefined) => (v == null || v === '' ? null : String(Number(v)))

/** 月末日 */
const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}

/** 支払期限：対象月から支払月（既定 翌月）後の支払日（既定 末日）。与后台 InvoiceService.dueDate 相同 */
export function dueDateOf(partner: Partner | undefined, month: string) {
  const months = partner?.paymentMonth ?? 1
  const day = partner?.paymentDay ?? 31
  const [y, m] = month.split('-').map(Number)
  const due = new Date(Date.UTC(y, m - 1 + months, 1))
  const ym = `${due.getUTCFullYear()}-${String(due.getUTCMonth() + 1).padStart(2, '0')}`
  const last = Number(monthEnd(ym).slice(8))
  return `${ym}-${String(Math.min(day, last)).padStart(2, '0')}`
}

/** 精算額（切り捨て）。超過は正、控除は負、未入力は null */
export function settlementOf(hours: string | null, terms: OrderLine) {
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

/** 税区分ごとの税抜額と消費税（合計してから一回だけ切り捨て） */
export function taxesOf(lines: InvoiceLine[]) {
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
      tax: String(Math.trunc((base * TAX_RATES[c]) / 100)),
    }
  })
}

export function billToOf(partner?: Partner, contact?: PartnerContact) {
  const name = contact
    ? contact.department
      ? `${contact.department} ${contact.name}`
      : contact.name
    : null
  return {
    name: partner?.name ?? '',
    postalCode: partner?.postalCode ?? null,
    address: partner?.address ?? null,
    contact: name,
  }
}

/** 対象月の請求書（取消・自分自身を除く）で請求済みの受注明細 */
export function invoicedLineIds(ctx: InvoiceContext, month: string, self?: string) {
  return new Set(
    ctx.invoices
      .filter((i) => i.billingMonth === month && i.status !== 'cancelled' && i.id !== self)
      .flatMap((i) => i.lines.map((l) => l.orderLineId))
      .filter((id): id is string => !!id),
  )
}

/**
 * 自動で請求する明細：人月・時間は明細期間（空は受注期間）が対象月に重なるもの、一式は期間の終わり（納品）が対象月のもの
 * （与后台 InvoiceService.billableLines 一致）
 */
export function billableLines(order: Order, month: string) {
  const start = `${month}-01`
  const end = monthEnd(month)
  return order.lines.filter((l) => {
    const lineEnd = l.endDate ?? order.endDate
    if (l.unit === 'lot') return lineEnd.slice(0, 7) === month
    return (l.startDate ?? order.startDate) <= end && lineEnd >= start
  })
}

/** 自動請求の対象から外す明細：対象月に請求済みのもの、一式はどの月でも請求済みのもの */
export function autoInvoicedLineIds(ctx: InvoiceContext, month: string) {
  const result = invoicedLineIds(ctx, month)
  const lots = new Set(
    ctx.orders.flatMap((o) => o.lines.filter((l) => l.unit === 'lot').map((l) => l.id)),
  )
  for (const i of ctx.invoices)
    if (i.status !== 'cancelled')
      for (const l of i.lines)
        if (l.orderLineId && lots.has(l.orderLineId)) result.add(l.orderLineId)
  return result
}

/** 请求 → 請求書の内容（金額・精算・消費税を計算）。検査は handlers 側 */
export function computeInvoice(ctx: InvoiceContext, d: InvoiceFormValues, current?: Invoice) {
  const order = d.orderId ? ctx.orders.find((o) => o.id === d.orderId) : undefined
  const partner = ctx.partners.find((p) => p.id === d.partnerId)
  const ids = new Set(current?.lines.map((l) => l.id) ?? [])
  const used = new Set<string>()
  const lines: InvoiceLine[] = d.lines.map((l) => {
    const source = l.orderLineId ? order?.lines.find((x) => x.id === l.orderLineId) : undefined
    const range = source?.settlement === 'range'
    const hours = range ? plain(l.workHours) : null
    const keep = l.id && ids.has(l.id) && !used.has(l.id)
    if (keep) used.add(l.id!)
    return {
      id: keep ? l.id! : `il-${++lineSeq}`,
      orderLineId: l.orderLineId ?? null,
      item: l.item,
      unit: l.unit,
      unitPrice: l.unitPrice,
      quantity: plain(l.quantity)!,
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
  const taxes = taxesOf(lines)
  const subtotal = sumAmounts(taxes.map((x) => x.base))
  const tax = sumAmounts(taxes.map((x) => x.tax))
  const contact = d.contactId ? ctx.contacts.find((c) => c.id === d.contactId) : undefined
  return {
    partnerId: d.partnerId,
    partner: partner ? { code: partner.code, name: partner.name } : null,
    contactId: d.contactId ?? null,
    orderId: d.orderId ?? null,
    order: order ? { number: order.number, title: order.title } : null,
    customerOrderNo: order?.customerOrderNo ?? null,
    title: d.title,
    billingMonth: d.billingMonth,
    invoiceDate: d.invoiceDate,
    dueDate: d.dueDate ?? dueDateOf(partner, d.billingMonth),
    currency: d.currency ?? 'JPY',
    subtotal,
    tax,
    total: sumAmounts([subtotal, tax]),
    taxes,
    lines,
    billTo: current?.status === 'issued' ? current.billTo : billToOf(partner, contact),
    note: d.note ?? null,
    // 下書き：入金はない
    paidAmount: '0',
    balance: sumAmounts([subtotal, tax]),
    paymentStatus: null,
    overdue: false,
    payments: [],
    // 送付日は送付記録から計算（invoice-handlers の present）
    deliveredOn: null,
  }
}

/** 業務時区（日本）の今日 yyyy-MM-dd */
export const tokyoToday = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())

/**
 * 入金状況を消込から計算し直す（与后台 PaymentService.recalculate + InvoiceService.responses 相同）。
 * 確定した請求書のみ入金状況・期限超過がある
 */
export function applyPayments(invoices: Invoice[], payments: Payment[]): Invoice[] {
  const today = tokyoToday()
  return invoices.map((inv) => {
    const list = payments
      .flatMap((p) =>
        p.allocations
          .filter((a) => a.invoiceId === inv.id)
          .map((a) => ({
            paymentId: p.id,
            paymentDate: p.paymentDate,
            amount: a.amount,
            fee: a.fee,
          })),
      )
      .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate))
    const paid = sumAmounts(list.flatMap((x) => [x.amount, x.fee]))
    const balance = String(Number(inv.total) - Number(paid))
    const issued = inv.status === 'issued'
    return {
      ...inv,
      paidAmount: paid,
      balance,
      paymentStatus: issued ? paymentStatusOf(paid, inv.total) : null,
      overdue: issued && Number(balance) > 0 && inv.dueDate < today,
      payments: list,
    }
  })
}

export const paymentStatusOf = (paid: string, total: string): PaymentStatus =>
  Number(paid) >= Number(total) ? 'paid' : Number(paid) > 0 ? 'partial' : 'unpaid'

/** 受注から対象月の下書きの请求（まだ請求していない明細、一式は期間の終わりの月）。請求する明細がなければ null */
export function generateRequest(
  ctx: InvoiceContext,
  order: Order,
  month: string,
  employeeName: (id: string) => string | null,
  /** 承認済みの作業時間（時間の明細の数量・上下割の稼働時間に入れる） */
  approved: ApprovedHoursOf = () => null,
): InvoiceFormValues | null {
  const invoiced = autoInvoicedLineIds(ctx, month)
  const lines = billableLines(order, month).filter((l) => !invoiced.has(l.id))
  if (!lines.length) return null
  const contact = ctx.contacts.find((c) => c.partnerId === order.partnerId && c.primary)
  return {
    partnerId: order.partnerId,
    contactId: contact?.id ?? null,
    orderId: order.id,
    title: order.title,
    billingMonth: month,
    invoiceDate: monthEnd(month),
    dueDate: null,
    currency: order.currency,
    lines: lines.map((l) => {
      const hours = approved(l.id)
      return {
        id: null,
        orderLineId: l.id,
        item: l.item,
        unit: l.unit,
        unitPrice: l.unitPrice,
        quantity: l.unit === 'month' ? '1' : l.unit === 'hour' ? (hours ?? '0') : l.quantity,
        taxCategory: 'standard',
        workHours: l.settlement === 'range' ? hours : null,
        note: l.employeeId ? employeeName(l.employeeId) : null,
      }
    }),
    note: null,
    version: null,
  }
}

/** 演示用の自社情報（与后台 DemoDataInitializer.demoCompany 相同） */
export const seedCompany = (): Company => ({
  name: '株式会社ソラーク',
  invoiceNumber: 'T1234567890123',
  postalCode: '100-0005',
  address: '東京都千代田区丸の内 1-1-1 丸の内ビル 10F',
  phone: '03-1234-5678',
  url: 'https://www.sorark.example',
  bankAccounts: [
    {
      bankName: 'みずほ銀行',
      branchName: '丸の内支店',
      accountType: 'ordinary',
      accountNumber: '1234567',
      accountHolder: 'カ）ソラーク',
    },
  ],
  payer: {
    clientCode: '1234567890',
    clientName: 'カ)ソラーク',
    bankCode: '0001',
    bankName: 'みずほ銀行',
    branchCode: '004',
    branchName: '丸の内中央',
    accountType: 'ordinary',
    accountNumber: '1234567',
  },
  transferFee: '660',
  mailSubject: null,
  mailBody: null,
  version: 0,
  ...seeded(),
})

/** 演示用の請求書（与后台 demoInvoices 相同）：最初の受注の 10 月分（確定）と 11 月分（下書き） */
export function seedInvoices(
  ctx: Omit<InvoiceContext, 'invoices'>,
  employeeName: (id: string) => string | null,
): Invoice[] {
  const invoices: Invoice[] = []
  const c = { ...ctx, invoices }
  const order = ctx.orders[0]
  const october = generateRequest(c, order, '2026-10', employeeName)!
  const hours = ['185', '130']
  october.lines = october.lines.map((l, i) => ({ ...l, workHours: hours[i] }))
  const issued = computeInvoice(c, october)
  invoices.push({
    ...issued,
    id: 'inv-1',
    number: invoiceNumber(1, issued.invoiceDate),
    status: 'issued',
    issuedAt: '2026-11-05T01:00:00Z',
    issuedByName: null,
    version: 2,
    ...seeded(),
  })
  const november = computeInvoice(c, generateRequest(c, order, '2026-11', employeeName)!)
  invoices.push({
    ...november,
    id: 'inv-2',
    number: null,
    status: 'draft',
    issuedAt: null,
    issuedByName: null,
    version: 0,
    ...seeded(),
  })
  return invoices
}

/** 演示用の入金（与后台 demoInvoices 相同）：10 月分に 11/30 入金、振込手数料 660 円 */
export function seedPayments(invoices: Invoice[]): Payment[] {
  const october = invoices[0]
  const amount = String(Number(october.total) - 660)
  return [
    {
      id: 'pay-1',
      partnerId: october.partnerId,
      partner: october.partner,
      paymentDate: '2026-11-30',
      amount,
      currency: october.currency,
      method: 'transfer',
      note: null,
      allocations: [
        {
          invoiceId: october.id,
          invoiceNumber: october.number,
          invoiceTitle: october.title,
          billingMonth: october.billingMonth,
          dueDate: october.dueDate,
          invoiceTotal: october.total,
          balance: october.total,
          amount,
          fee: '660',
        },
      ],
      allocatedAmount: amount,
      unallocatedAmount: '0',
      version: 0,
      ...seeded(),
    },
  ]
}
