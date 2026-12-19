import { useAuthStore } from '@sorark/raku/core'
import { dashboardApi } from '@/services/dashboard'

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

describe('ホーム', () => {
  it('自分の待ち作業：今月の作業表・未申請の経費・年休', async () => {
    loginAs('member')
    const d = await dashboardApi.get()
    expect(d.me?.worktime.at(-1)?.month).toBe(tokyoToday().slice(0, 7))
    expect(d.me?.expenses.open).toBe(1)
    expect(d.me?.leave).not.toBeNull()
  })
})
