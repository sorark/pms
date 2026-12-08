import { useAuthStore } from '@sorark/raku/core'
import { emptyFormValues, toFormValues } from '@/components/payment/form-values'
import { invoicesApi } from '@/services/invoices'
import { paymentsApi } from '@/services/payments'
import { paymentFormSchema, type PaymentFormInput } from '@/types/payment'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const form = (patch: Partial<PaymentFormInput>) =>
  paymentFormSchema.parse({ ...emptyFormValues(), paymentDate: '2026-12-25', ...patch })

describe('入金フォーム', () => {
  it('入金額は 0 より大きい、手数料の空は null', () => {
    expect(paymentFormSchema.safeParse({ ...emptyFormValues('pt-1'), amount: '0' }).success).toBe(
      false,
    )
    const v = form({
      partnerId: 'pt-1',
      amount: '１,０００',
      allocations: [{ invoiceId: 'inv-1', amount: '1000', fee: '' }],
    })
    expect(v.amount).toBe('1000')
    expect(v.allocations[0].fee).toBeNull()
  })
})

describe('入金・消込', () => {
  it('キーワードは顧客コード・名称・備考で探せる', async () => {
    loginAs('keiri')
    expect((await paymentsApi.list({ keyword: 'T00001' })).total).toBe(1)
    expect((await paymentsApi.list({ keyword: 'さくら' })).total).toBe(1)
    expect((await paymentsApi.list({ keyword: 'T00002' })).total).toBe(0)
  })

  it('演示数据：10 月分は手数料 660 円差し引きで入金済み', async () => {
    loginAs('keiri')
    const [october] = (await invoicesApi.list({ month: '2026-10' })).list
    expect(october).toMatchObject({
      paidAmount: '1622500',
      balance: '0',
      paymentStatus: 'paid',
      overdue: false,
      payments: [{ amount: '1621840', fee: '660' }],
    })
    const { list } = await paymentsApi.list({})
    expect(list[0]).toMatchObject({ allocatedAmount: '1621840', unallocatedAmount: '0' })
    // 下書きには入金状況がない
    expect((await invoicesApi.list({ month: '2026-11' })).list[0].paymentStatus).toBeNull()
  })

  it('消込を減らすと一部入金・期限超過、残りを手数料込みで入金すると入金済み', async () => {
    loginAs('keiri')
    const [payment] = (await paymentsApi.list({})).list
    const v = toFormValues(payment)
    v.amount = '1000000'
    v.allocations = [{ ...v.allocations[0], amount: '1000000', fee: '' }]
    await paymentsApi.update(payment.id, paymentFormSchema.parse(v))
    const october = (await invoicesApi.list({ payment: 'partial' })).list[0]
    expect(october).toMatchObject({ balance: '622500', overdue: true })
    expect((await invoicesApi.list({ payment: 'overdue' })).total).toBe(1)

    // 未回収の請求書：残高 622,500
    const open = await paymentsApi.openInvoices(october.partnerId)
    expect(open).toMatchObject([{ id: october.id, balance: '622500', paymentStatus: 'partial' }])
    // 残高を超える消込はその行のエラー、入金額を超える消込は消込全体のエラー
    await expect(
      paymentsApi.create(
        form({
          partnerId: october.partnerId,
          amount: '700000',
          allocations: [{ invoiceId: october.id, amount: '700000', fee: '' }],
        }),
      ),
    ).rejects.toMatchObject({
      status: 400,
      fieldErrors: { 'allocations[0].amount': expect.any(String) },
    })
    await expect(
      paymentsApi.create(
        form({
          partnerId: october.partnerId,
          amount: '600000',
          allocations: [{ invoiceId: october.id, amount: '621840', fee: '660' }],
        }),
      ),
    ).rejects.toMatchObject({ status: 400, fieldErrors: { allocations: expect.any(String) } })
    await paymentsApi.create(
      form({
        partnerId: october.partnerId,
        amount: '621840',
        allocations: [{ invoiceId: october.id, amount: '621840', fee: '660' }],
      }),
    )
    expect((await invoicesApi.detail(october.id)).paymentStatus).toBe('paid')
    // 消込済みの請求書は取消できない
    await expect(
      invoicesApi.cancel(october.id, { version: october.version, reason: '取消' }),
    ).rejects.toMatchObject({
      status: 409,
    })
  })

  it('受注担当は参照のみ、一般社員は参照できない', async () => {
    loginAs('bucho')
    expect((await paymentsApi.list({})).total).toBe(1)
    await expect(
      paymentsApi.create(form({ partnerId: 'pt-1', amount: '1000' })),
    ).rejects.toMatchObject({ status: 403 })
    loginAs('member')
    await expect(paymentsApi.list({})).rejects.toMatchObject({ status: 403 })
  })
})
