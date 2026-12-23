import { useAuthStore } from '@sorark/raku/core'
import { profitsApi } from '@/services/profits'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

describe('月度粗利', () => {
  it('演示数据：10 月は売上（確定した請求書）− 原価（確定した仕入）、データのない月も 0 で並ぶ', async () => {
    loginAs('bucho')
    const s = await profitsApi.summary({ from: '2026-09', to: '2026-12' })
    expect(s.months.map((m) => m.month)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12'])
    expect(s.months[1].amounts).toEqual({
      sales: '1475000',
      cost: '1147200',
      profit: '327800',
      rate: '22.2',
    })
    expect(s.months[0].amounts.rate).toBeNull()
    // 11 月：受注に関連付けた経費精算（交通費 1,520 円）が第一開発部の原価に入る
    expect(s.months[2].amounts.cost).toBe('1520')
    expect(s.rows.map((r) => [r.code, r.amounts.profit])).toEqual([
      ['SS1', '873480'],
      ['DS', '-547200'],
    ])

    const orders = await profitsApi.summary({ from: '2026-10', to: '2026-10', groupBy: 'order' })
    expect(orders.rows.map((r) => r.code)).toEqual(['J2026-0001', 'J2026-0004'])
  })

  it('期間の誤りは 400、権限のない社員は 403', async () => {
    loginAs('keiri')
    await expect(profitsApi.summary({ from: '2026-12', to: '2026-10' })).rejects.toMatchObject({
      status: 400,
    })
    await expect(profitsApi.summary({ from: '2023-01', to: '2026-01' })).rejects.toMatchObject({
      status: 400,
    })
    loginAs('member')
    await expect(profitsApi.summary({})).rejects.toMatchObject({ status: 403 })
  })
})
