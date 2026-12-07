import type { OpenInvoice, Payment, PaymentFormInput } from '@/types/payment'

/** 請求書の表示名：番号 件名（対象月） */
export const invoiceLabel = (i: Pick<OpenInvoice, 'number' | 'title' | 'billingMonth'>) =>
  `${i.number} ${i.title}（${i.billingMonth}）`

/** 業務時区（日本）の今日 yyyy-MM-dd */
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())

/** 新建：入金日は今日、方法は振込、消込なし */
export const emptyFormValues = (partnerId = ''): PaymentFormInput => ({
  partnerId,
  paymentDate: today(),
  amount: '',
  currency: '',
  method: 'transfer',
  note: '',
  allocations: [],
})

/** 编辑：表单初始值取自入金。手数料 0 は空にする */
export const toFormValues = (p: Payment): PaymentFormInput => ({
  partnerId: p.partnerId,
  paymentDate: p.paymentDate,
  amount: p.amount,
  currency: p.currency,
  method: p.method,
  note: p.note ?? '',
  allocations: p.allocations.map((a) => ({
    invoiceId: a.invoiceId,
    amount: a.amount,
    fee: /^0+(\.0+)?$/.test(a.fee) ? '' : a.fee,
  })),
  version: p.version,
})
