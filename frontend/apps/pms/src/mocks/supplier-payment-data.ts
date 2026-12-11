import { seeded } from '@sorark/raku/mocks'
import type { SupplierBill } from '@/types/supplier-bill'
import type { SupplierPayment } from '@/types/supplier-payment'
import { paymentStatusOf } from './invoice-data'

/** 仕入への支払（消込）を全支払から集める（支払日順） */
export function billPayments(billId: string, payments: SupplierPayment[]) {
  return payments
    .flatMap((p) =>
      p.allocations
        .filter((a) => a.billId === billId)
        .map((a) => ({
          paymentId: p.id,
          paymentDate: p.paymentDate,
          method: p.method,
          amount: a.amount,
          fee: a.fee,
        })),
    )
    .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate))
}

/** 仕入の支払済み額（消込額 + 手数料） */
export const billPaid = (billId: string, payments: SupplierPayment[]) =>
  billPayments(billId, payments).reduce((s, p) => s + Number(p.amount) + Number(p.fee), 0)

/** 仕入の支払状況（与后台 SupplierBillService.responses 相同）：確定した仕入のみ */
export function withPayments(b: SupplierBill, payments: SupplierPayment[]): SupplierBill {
  const list = billPayments(b.id, payments)
  const paid = billPaid(b.id, payments)
  return {
    ...b,
    paidAmount: String(paid),
    balance: String(Number(b.total) - paid),
    paymentStatus: b.status === 'confirmed' ? paymentStatusOf(String(paid), b.total) : null,
    payments: list,
  }
}

/** 演示数据（与后台 DemoDataInitializer 相同）：10 月分の PG の仕入は 11/30 に振込済み（当方負担） */
export function seedSupplierPayments(bills: SupplierBill[]): SupplierPayment[] {
  const pg = bills[0]
  return [
    {
      id: 'sp-1',
      partnerId: pg.partnerId,
      partner: pg.partner,
      transferFeeBearer: 'ours',
      paymentDate: '2026-11-30',
      amount: pg.total,
      fee: '0',
      currency: pg.currency,
      method: 'transfer',
      note: null,
      allocations: [
        {
          billId: pg.id,
          billNumber: pg.number,
          purchaseOrder: pg.purchaseOrder,
          billingMonth: pg.billingMonth,
          dueDate: pg.dueDate,
          billTotal: pg.total,
          balance: pg.total,
          amount: pg.total,
          fee: '0',
        },
      ],
      version: 0,
      ...seeded('2026-11-30T03:00:00Z'),
    },
  ]
}
