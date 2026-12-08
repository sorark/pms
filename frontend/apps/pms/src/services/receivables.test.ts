import { useAuthStore } from '@sorark/raku/core'
import { invoicesApi } from '@/services/invoices'
import { paymentsApi } from '@/services/payments'
import { receivablesApi } from '@/services/receivables'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())
const daysSince = (date: string) => (Date.parse(today) - Date.parse(date)) / 86_400_000

describe('売掛金残高', () => {
  it('演示データは入金済みで残高なし。入金を取り消すと支払期限からの経過日数で区分される', async () => {
    loginAs('keiri')
    expect(await receivablesApi.summary()).toMatchObject({ asOf: today, rows: [], totals: [] })

    const { list } = await paymentsApi.list({})
    await paymentsApi.remove(list[0].id, list[0].version)
    const s = await receivablesApi.summary()
    expect(s.rows).toHaveLength(1)
    const row = s.rows[0]
    expect(row).toMatchObject({
      partnerName: '株式会社さくらシステムズ',
      currency: 'JPY',
      invoiceCount: 1,
      oldestDueDate: '2026-11-30',
    })
    const days = daysSince('2026-11-30')
    const bucket =
      days <= 0 ? 'notDue' : days <= 30 ? 'overdue30' : days <= 60 ? 'overdue60' : 'overdueOver60'
    expect(row.aging[bucket]).toBe('1622500')
    expect(row.aging.total).toBe('1622500')
    expect(s.totals).toEqual([{ currency: 'JPY', invoiceCount: 1, aging: row.aging }])

    // 請求一覧の「未結清」から同じ請求書を開ける
    const outstanding = await invoicesApi.list({ partnerId: row.partnerId, payment: 'outstanding' })
    expect(outstanding.list.map((i) => i.balance)).toEqual(['1622500'])
  })

  it('CSV 出力は後台任务、一般社員は参照できない', async () => {
    loginAs('keiri')
    const job = await receivablesApi.export()
    expect(job).toMatchObject({ type: 'receivable.export', status: 'queued' })
    loginAs('member')
    await expect(receivablesApi.summary()).rejects.toMatchObject({ status: 403 })
  })
})
