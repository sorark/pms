import { useAuthStore } from '@sorark/raku/core'
import { dashboardApi } from '@/services/dashboard'
import { ordersApi } from '@/services/orders'
import { toFormValues } from '@/components/order/form-values'
import { orderFormSchema } from '@/types/order'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const tokyoToday = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())
const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

describe('ホーム', () => {
  it('自分の待ち作業：今月の作業表・未申請の経費・年休。権限のない部分は null', async () => {
    loginAs('member')
    const d = await dashboardApi.get()
    expect(d.me?.worktime.at(-1)?.month).toBe(tokyoToday().slice(0, 7))
    expect(d.me?.expenses.open).toBe(1)
    expect(d.me?.leave).not.toBeNull()
    expect(d.orders).not.toBeNull()
    expect(d.billing).toBeNull()

    loginAs('keiri')
    const k = await dashboardApi.get()
    expect(k.billing?.unbilled).toHaveLength(2)
    expect(k.billing?.receivables).toBeInstanceOf(Array)
  })

  it('終了が近い受注：同じプロジェクトに次の期間の受注を登録すると更新済み', async () => {
    loginAs('bucho')
    const today = tokyoToday()
    const { list } = await ordersApi.list({
      page: 1,
      pageSize: 20,
      keyword: '基幹システム保守・開発支援',
    })
    const order = await ordersApi.detail(list[0].id)
    const values = toFormValues(order)
    await ordersApi.update(
      order.id,
      orderFormSchema.parse({
        ...values,
        startDate: addDays(today, -90),
        endDate: addDays(today, 20),
        lines: values.lines.map((l) => ({ ...l, startDate: '', endDate: '' })),
      }),
    )
    const before = await dashboardApi.get()
    const item = before.orders?.expiring.find((o) => o.id === order.id)
    expect(item).toMatchObject({ endDate: addDays(today, 20) })
    const renewed = item!.renewed

    // 次の期間の受注（同じプロジェクト、終了日の翌日から）
    if (!renewed) {
      await ordersApi.create(
        orderFormSchema.parse({
          ...values,
          status: 'prospect',
          orderDate: '',
          startDate: addDays(today, 21),
          endDate: addDays(today, 200),
          lines: values.lines.map(({ id: _id, ...l }) => ({ ...l, startDate: '', endDate: '' })),
          version: undefined,
        }),
      )
    }
    const after = await dashboardApi.get()
    expect(after.orders?.expiring.find((o) => o.id === order.id)?.renewed).toBe(true)
  })
})
