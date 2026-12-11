import { useAuthStore, type ApiError } from '@sorark/raku/core'
import { toFormValues } from '@/components/supplier-bill/form-values'
import { purchaseOrdersApi } from '@/services/purchase-orders'
import { supplierBillsApi } from '@/services/supplier-bills'
import { supplierBillFormSchema, type SupplierBillFormInput } from '@/types/supplier-bill'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const parse = (v: SupplierBillFormInput) => supplierBillFormSchema.parse(v)

describe('仕入', () => {
  it('演示数据：10 月分は確定、精算・消費税は后台と同じ', async () => {
    loginAs('keiri')
    const page = await supplierBillsApi.list({ month: '2026-10', sort: 'total.desc' })
    expect(page.total).toBe(2)
    expect(page.list.map((b) => [b.status, b.subtotal, b.tax, b.total])).toEqual([
      ['confirmed', '600000', '60000', '660000'],
      ['confirmed', '547200', '54720', '601920'],
    ])
    const nov = await supplierBillsApi.list({ month: '2026-11', status: 'draft', keyword: 'PG' })
    expect(nov.list[0].lines[0].settlementAmount).toBe('20350')
  })

  it('発注から作成 → 稼働時間で精算・端数処理 → 経理が確定 → 下書きに戻す', async () => {
    loginAs('bucho')
    const candidates = await supplierBillsApi.candidates('2026-12')
    const pg = candidates.find((c) => c.title.includes('PG'))!
    const bill = await supplierBillsApi.generate(pg.purchaseOrderId, '2026-12')
    expect(bill.number).toMatch(/^B\d{4}-\d{4}$/)
    expect(bill.billDate).toBe('2026-12-31')
    expect(bill.dueDate).toBe('2027-01-31')
    expect(bill.lines[0]).toMatchObject({
      quantity: '1',
      lowerHours: '140',
      settlementAmount: null,
    })
    // 同じ発注・同じ月は一件
    await expect(supplierBillsApi.generate(pg.purchaseOrderId, '2026-12')).rejects.toMatchObject({
      status: 409,
    })

    const form = toFormValues(bill)
    form.lines[0].workHours = '130.25'
    form.taxRounding = 'up'
    const saved = await supplierBillsApi.update(bill.id, parse(form))
    expect(saved.lines[0].settlementAmount).toBe('-41925')
    expect([saved.subtotal, saved.tax, saved.total]).toEqual(['558075', '55808', '613883'])

    // 確定は経理だけ
    await expect(supplierBillsApi.confirm(saved.id, saved.version)).rejects.toMatchObject({
      status: 403,
    })
    loginAs('keiri')
    const confirmed = await supplierBillsApi.confirm(saved.id, saved.version)
    expect(confirmed.status).toBe('confirmed')
    loginAs('bucho')
    await expect(
      supplierBillsApi.update(saved.id, parse(toFormValues(confirmed))),
    ).rejects.toMatchObject({ status: 409 })
    loginAs('keiri')
    const reopened = await supplierBillsApi.reopen(confirmed.id, {
      version: confirmed.version,
      reason: '稼働時間が違います',
    })
    expect(reopened.status).toBe('draft')
  })

  it('稼働時間未入力・数量 0 では確定できない、仕入のある発注は削除できない', async () => {
    loginAs('keiri')
    const nov = await supplierBillsApi.list({ month: '2026-11', keyword: 'データ入力' })
    const bill = nov.list[0]
    const form = toFormValues(bill)
    form.lines[0].quantity = '0'
    loginAs('bucho')
    const saved = await supplierBillsApi.update(bill.id, parse(form))
    loginAs('keiri')
    const error = (await supplierBillsApi
      .confirm(saved.id, saved.version)
      .catch((e) => e)) as ApiError
    expect(error.status).toBe(400)
    loginAs('bucho')
    const purchase = await purchaseOrdersApi.detail(bill.purchaseOrderId)
    await expect(purchaseOrdersApi.remove(purchase.id, purchase.version)).rejects.toMatchObject({
      status: 409,
    })
  })

  it('単価の小数位は通貨（円は整数）', () => {
    const result = supplierBillFormSchema.safeParse({
      purchaseOrderId: 'po-1',
      billingMonth: '2026-12',
      billDate: '2026-12-31',
      currency: 'JPY',
      lines: [
        {
          item: 'x',
          unit: 'lot',
          unitPrice: '1.5',
          quantity: '1',
          taxCategory: 'standard',
        },
      ],
    } satisfies SupplierBillFormInput)
    expect(result.success).toBe(false)
    expect(result.error?.issues[0].path).toEqual(['lines', 0, 'unitPrice'])
  })
})
