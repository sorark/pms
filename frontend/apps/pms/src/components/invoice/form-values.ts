import type { Invoice, InvoiceFormInput, InvoiceLineInput } from '@/types/invoice'
import type { Order, OrderLine } from '@/types/order'

/** 業務時区（日本）の今月 yyyy-MM */
export const currentMonth = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit' })
    .format(new Date())
    .slice(0, 7)

/** yyyy-MM から n か月ずらした月 */
export function shiftMonth(month: string, n: number) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

/** 月の末日 yyyy-MM-dd */
export function monthEnd(month: string) {
  const [y, m] = month.split('-').map(Number)
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}

/** 対象月の選択肢：12 か月前〜3 か月後（新しい順） */
export function monthOptions(selected?: string) {
  const now = currentMonth()
  const months = Array.from({ length: 16 }, (_, i) => shiftMonth(now, 3 - i))
  if (selected && !months.includes(selected)) months.push(selected)
  return months.map((m) => ({ value: m, label: m }))
}

/** 受注明細の表示名：品目（要員） */
export const orderLineLabel = (l: OrderLine) =>
  l.employee ? `${l.item}（${l.employee.name}）` : l.item

/** 手動で追加する明細の初期値 */
export const newLine = (): InvoiceLineInput => ({
  orderLineId: '',
  item: '',
  unit: 'lot',
  unitPrice: '',
  quantity: '1',
  taxCategory: 'standard',
  workHours: '',
  note: '',
})

/** 受注明細から追加する明細：品目・単位・単価を写す（人月・式は数量 1、時間は実績を入力） */
export const fromOrderLine = (l: OrderLine): InvoiceLineInput => ({
  orderLineId: l.id,
  item: l.item,
  unit: l.unit,
  unitPrice: l.unitPrice,
  quantity: l.unit === 'hour' ? '0' : '1',
  taxCategory: 'standard',
  workHours: '',
  note: l.employee?.name ?? '',
})

/** 编辑：表单初始值取自請求書 */
export function toFormValues(i: Invoice): InvoiceFormInput {
  return {
    partnerId: i.partnerId,
    contactId: i.contactId ?? '',
    orderId: i.orderId ?? '',
    title: i.title,
    billingMonth: i.billingMonth,
    invoiceDate: i.invoiceDate,
    dueDate: i.dueDate,
    currency: i.currency,
    lines: i.lines.map((l) => ({
      id: l.id,
      orderLineId: l.orderLineId ?? '',
      item: l.item,
      unit: l.unit,
      unitPrice: l.unitPrice,
      quantity: l.quantity,
      taxCategory: l.taxCategory,
      workHours: l.workHours ?? '',
      note: l.note ?? '',
    })),
    note: i.note ?? '',
    version: i.version,
  }
}

/**
 * 新建：対象月は先月、請求日は対象月の末日、支払期限は空（后台で計算）。
 * 受注から作るときは件名・通貨を受注から取り、明細は受注明細（人月・時間・式すべて）
 */
export function emptyFormValues(partnerId: string, order?: Order): InvoiceFormInput {
  const month = shiftMonth(currentMonth(), -1)
  return {
    partnerId,
    contactId: '',
    orderId: order?.id ?? '',
    title: order?.title ?? '',
    billingMonth: month,
    invoiceDate: monthEnd(month),
    dueDate: '',
    currency: order?.currency ?? '',
    lines: order ? order.lines.map(fromOrderLine) : [newLine()],
    note: '',
  }
}
