import { useAuthStore, type ApiError } from '@sorark/raku/core'
import { supplierBillsApi } from '@/services/supplier-bills'
import { supplierPaymentsApi } from '@/services/supplier-payments'
import { supplierPaymentFormSchema } from '@/types/supplier-payment'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

/** 10 月分の確定済み仕入のうち、まだ支払っていないもの（演示数据） */
async function openOctoberBill() {
  const page = await supplierBillsApi.list({ month: '2026-10', paymentStatus: 'open' })
  expect(page.total).toBe(1)
  return page.list[0]
}

describe('支払・買掛金', () => {
  it('演示数据：10 月分の PG は支払済み、もう 1 件は買掛金に残る', async () => {
    loginAs('keiri')
    const paid = await supplierBillsApi.list({ month: '2026-10', paymentStatus: 'paid' })
    expect(paid.list).toHaveLength(1)
    expect(paid.list[0]).toMatchObject({ paymentStatus: 'paid', balance: '0' })
    expect(paid.list[0].payments).toHaveLength(1)

    const open = await openOctoberBill()
    expect(open).toMatchObject({ paymentStatus: 'unpaid', paidAmount: '0' })
    expect(open.balance).toBe(open.total)

    const payables = await supplierPaymentsApi.payables()
    const row = payables.rows.find((r) => r.partnerId === open.partnerId)
    expect(row?.balance).toBe(open.total)

    const list = await supplierPaymentsApi.list({})
    expect(list.total).toBe(1)
    expect(list.list[0].paymentDate).toBe('2026-11-30')
  })

  it('一部支払 → 残高を超えると 400 → 削除で未払に戻る', async () => {
    loginAs('keiri')
    const bill = await openOctoberBill()
    const openBills = await supplierPaymentsApi.openBills(bill.partnerId)
    expect(openBills.map((b) => b.id)).toContain(bill.id)

    const values = (amount: string) =>
      supplierPaymentFormSchema.parse({
        partnerId: bill.partnerId,
        paymentDate: '2026-12-10',
        currency: '',
        method: 'transfer',
        note: '',
        allocations: [{ billId: bill.id, amount, fee: '' }],
      })
    await expect(
      supplierPaymentsApi.create(values(String(Number(bill.total) + 1))),
    ).rejects.toMatchObject({ status: 400 } satisfies Partial<ApiError>)

    const payment = await supplierPaymentsApi.create(values('100000'))
    expect(payment.amount).toBe('100000')
    const partial = await supplierBillsApi.detail(bill.id)
    expect(partial).toMatchObject({ paymentStatus: 'partial', paidAmount: '100000' })
    expect(partial.payments.map((p) => p.paymentId)).toEqual([payment.id])

    await supplierPaymentsApi.remove(payment.id, payment.version)
    expect((await supplierBillsApi.detail(bill.id)).paymentStatus).toBe('unpaid')
  })

  it('一括支払登録で支払済みになり、全銀データを作成できる', async () => {
    loginAs('keiri')
    const bill = await openOctoberBill()
    const created = await supplierPaymentsApi.batch('2026-12-15', [bill.id])
    expect(created).toHaveLength(1)
    expect((await supplierBillsApi.detail(bill.id)).paymentStatus).toBe('paid')

    const blob = await supplierPaymentsApi.zengin(created.map((p) => p.id))
    const lines = (await blob.text()).split('\r\n').filter(Boolean)
    expect(lines.map((l) => l[0])).toEqual(['1', '2', '8', '9'])
  })

  it('支払・買掛金は経理のみ（事業部は参照できない）', async () => {
    loginAs('bucho')
    await expect(supplierPaymentsApi.payables()).rejects.toMatchObject({ status: 403 })
    await expect(supplierPaymentsApi.list({})).rejects.toMatchObject({ status: 403 })
  })
})
