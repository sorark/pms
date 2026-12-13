import { useAuthStore, type ApiError } from '@sorark/raku/core'
import { parseHolidayCsv } from '@/mocks/attendance-data'
import { calendarApi } from '@/services/calendar'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

async function fails(promise: Promise<unknown>) {
  try {
    await promise
  } catch (e) {
    return e as ApiError
  }
  throw new Error('expected an error')
}

describe('会社カレンダー：祝日の取り込み', () => {
  it('内閣府の CSV から今年以降の祝日と年末年始を登録、削除した日付は再登録しない', async () => {
    loginAs('member')
    expect((await fails(calendarApi.importFromCao(true))).status).toBe(403)

    loginAs('sysops')
    const result = await calendarApi.importFromCao(true)
    expect(result.lastDate).toBe('2028-11-23')
    // 2028 年：祝日 16 日 + 年末年始 5 日（2027 年までは初期データにある）
    expect(result.added).toBe(21)
    const y2028 = await calendarApi.list(2028)
    expect(y2028.map((h) => h.date)).toContain('2028-03-20')
    expect(y2028.find((h) => h.date === '2028-12-29')?.name).toBe('年末年始休暇')

    const jan3 = y2028.find((h) => h.date === '2028-01-03')!
    await calendarApi.remove(jan3.id, jan3.version)
    expect((await calendarApi.importFromCao(true)).added).toBe(0)
    expect((await calendarApi.list(2028)).map((h) => h.date)).not.toContain('2028-01-03')
  })

  it('CSV の解析：見出しは読み飛ばし、BOM・引用符を許し、形式が違う行は行番号を返す', () => {
    const parsed = parseHolidayCsv(
      '\uFEFF国民の祝日・休日月日,国民の祝日・休日名称\n"2029/1/1","元日"\n',
    )
    expect(parsed instanceof Map && [...parsed]).toEqual([['2029-01-01', '元日']])
    expect(parseHolidayCsv('2029/1/1,元日\n2029/13/1,誤り\n')).toEqual({ line: 2 })
    expect(parseHolidayCsv('')).toEqual({ line: 1 })
  })
})
