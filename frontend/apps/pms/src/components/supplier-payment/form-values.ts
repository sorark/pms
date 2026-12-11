import type { OpenBill, SupplierPayment, SupplierPaymentFormInput } from '@/types/supplier-payment'

/** 仕入の表示名：番号 発注件名（対象月） */
export const billLabel = (b: Pick<OpenBill, 'number' | 'purchaseOrder' | 'billingMonth'>) =>
  `${b.number} ${b.purchaseOrder?.name ?? ''}（${b.billingMonth}）`

/** 業務時区（日本）の今日 yyyy-MM-dd */
export const tokyoToday = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())

const isZero = (v: string) => /^0+(\.0+)?$/.test(v)

/** 新建：支払日は今日、方法は振込、消込なし */
export const emptyFormValues = (partnerId = ''): SupplierPaymentFormInput => ({
  partnerId,
  paymentDate: tokyoToday(),
  currency: '',
  method: 'transfer',
  note: '',
  allocations: [],
})

/** 编辑：表单初始值取自支払。手数料 0 は空にする */
export const toFormValues = (p: SupplierPayment): SupplierPaymentFormInput => ({
  partnerId: p.partnerId,
  paymentDate: p.paymentDate,
  currency: p.currency,
  method: p.method,
  note: p.note ?? '',
  allocations: p.allocations.map((a) => ({
    billId: a.billId,
    amount: a.amount,
    fee: isZero(a.fee) ? '' : a.fee,
  })),
  version: p.version,
})
