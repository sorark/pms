import { seeded } from '@sorark/raku/mocks'
import type { Holiday } from '@/types/calendar'
import type { Employee } from '@/types/employee'
import type { LeaveGrant } from '@/types/leave'
import { overtimeMinutesOf, type TimePeriod } from '@/types/worktime'

/** 会社カレンダーの休日（与后台 V24__attendance.sql の初期データ一致） */
const HOLIDAYS: [string, string][] = [
  ['2025-12-29', '年末年始休暇'],
  ['2025-12-30', '年末年始休暇'],
  ['2025-12-31', '年末年始休暇'],
  ['2026-01-01', '元日'],
  ['2026-01-02', '年末年始休暇'],
  ['2026-01-03', '年末年始休暇'],
  ['2026-01-12', '成人の日'],
  ['2026-02-11', '建国記念の日'],
  ['2026-02-23', '天皇誕生日'],
  ['2026-03-20', '春分の日'],
  ['2026-04-29', '昭和の日'],
  ['2026-05-03', '憲法記念日'],
  ['2026-05-04', 'みどりの日'],
  ['2026-05-05', 'こどもの日'],
  ['2026-05-06', '振替休日'],
  ['2026-07-20', '海の日'],
  ['2026-08-11', '山の日'],
  ['2026-09-21', '敬老の日'],
  ['2026-09-22', '国民の休日'],
  ['2026-09-23', '秋分の日'],
  ['2026-10-12', 'スポーツの日'],
  ['2026-11-03', '文化の日'],
  ['2026-11-23', '勤労感謝の日'],
  ['2026-12-29', '年末年始休暇'],
  ['2026-12-30', '年末年始休暇'],
  ['2026-12-31', '年末年始休暇'],
  ['2027-01-01', '元日'],
  ['2027-01-02', '年末年始休暇'],
  ['2027-01-03', '年末年始休暇'],
  ['2027-01-11', '成人の日'],
  ['2027-02-11', '建国記念の日'],
  ['2027-02-23', '天皇誕生日'],
  ['2027-03-21', '春分の日'],
  ['2027-03-22', '振替休日'],
  ['2027-04-29', '昭和の日'],
  ['2027-05-03', '憲法記念日'],
  ['2027-05-04', 'みどりの日'],
  ['2027-05-05', 'こどもの日'],
  ['2027-07-19', '海の日'],
  ['2027-08-11', '山の日'],
  ['2027-09-20', '敬老の日'],
  ['2027-09-23', '秋分の日'],
  ['2027-10-11', 'スポーツの日'],
  ['2027-11-03', '文化の日'],
  ['2027-11-23', '勤労感謝の日'],
  ['2027-12-29', '年末年始休暇'],
  ['2027-12-30', '年末年始休暇'],
  ['2027-12-31', '年末年始休暇'],
]

/**
 * mock の「内閣府の CSV」（Shift_JIS ではなく文字列）：2027 年の一部と 2028 年の祝日。
 * 2028 年の春分・秋分は計算値（官報の公表は 2027 年 2 月）
 */
export const MOCK_CAO_CSV = `国民の祝日・休日月日,国民の祝日・休日名称
2027/1/1,元日
2027/11/23,勤労感謝の日
2028/1/1,元日
2028/1/10,成人の日
2028/2/11,建国記念の日
2028/2/23,天皇誕生日
2028/3/20,春分の日
2028/4/29,昭和の日
2028/5/3,憲法記念日
2028/5/4,みどりの日
2028/5/5,こどもの日
2028/7/17,海の日
2028/8/11,山の日
2028/9/18,敬老の日
2028/9/22,秋分の日
2028/10/9,スポーツの日
2028/11/3,文化の日
2028/11/23,勤労感謝の日
`

/** 祝日 CSV の解析（与后台 HolidayImportService.parse 一致）。形式が違う行は行番号を返す */
export function parseHolidayCsv(text: string): Map<string, string> | { line: number } {
  const result = new Map<string, string>()
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim()
    if (!line) continue
    const cols = line.split(',').map((c) =>
      c
        .trim()
        .replace(/^"(.*)"$/, '$1')
        .trim(),
    )
    const m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(cols[0])
    const date = m && `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
    const valid =
      !!date &&
      !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) &&
      new Date(`${date}T00:00:00Z`).toISOString().startsWith(date)
    if (!valid) {
      if (result.size === 0 && i === 0) continue
      return { line: i + 1 }
    }
    const name = cols[1] ?? ''
    if (!name || name.length > 50) return { line: i + 1 }
    result.set(date, name)
  }
  return result.size ? result : { line: 1 }
}

/** 年末年始休暇（1/1 は元日として CSV にある） */
export const YEAR_END_DAYS = ['12-29', '12-30', '12-31', '01-02', '01-03']

export const seedHolidays = (): Holiday[] =>
  HOLIDAYS.map(([date, name], i) => {
    const { updatedAt, updatedByName } = seeded()
    return {
      id: `hd-${i + 1}`,
      date,
      name,
      version: 0,
      updatedAt,
      updatedByName: updatedByName ?? null,
    }
  })

export const isWeekend = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay()
  return d === 0 || d === 6
}

export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

export type Period = TimePeriod

/** 平日の残業（分）：画面と同じ計算（与后台 WorkHours.overtimeMinutes 一致） */
export const overtimeMinutes = overtimeMinutesOf

// ---------------------------------------------------------------- 年休（与后台 LeaveRules / LeaveService 一致）

export type MockLeaveGrant = LeaveGrant & { employeeId: string }

const GRANT_DAYS = [10, 11, 12, 14, 16, 18, 20]

const addMonths = (date: string, months: number) => {
  const [y, m, d] = date.split('-').map(Number)
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`
}

export const leaveEligible = (e: Employee) => e.type === 'regular' || e.type === 'contract'

/** 入社日から until までの自動付与 */
export function autoGrants(hireDate: string, until: string) {
  const result: { date: string; days: number }[] = []
  for (let n = 0; ; n++) {
    const date = addMonths(hireDate, 6 + 12 * n)
    if (date > until) return result
    result.push({ date, days: GRANT_DAYS[Math.min(n, GRANT_DAYS.length - 1)] })
  }
}

export function nextAutoGrant(hireDate: string, after: string) {
  for (let n = 0; ; n++) {
    const date = addMonths(hireDate, 6 + 12 * n)
    if (date > after) return { date, days: GRANT_DAYS[Math.min(n, GRANT_DAYS.length - 1)] }
  }
}

/** 今日までの自動付与のうち、まだ有効で未登録のものを登録する */
export function ensureAutoGrants(
  grants: MockLeaveGrant[],
  e: Employee,
  today: string,
  nextId: () => number,
) {
  if (!leaveEligible(e)) return
  for (const g of autoGrants(e.hireDate, today)) {
    const expire = addMonths(g.date, 24)
    if (expire <= today) continue
    if (e.retireDate && g.date > e.retireDate) continue
    if (grants.some((x) => x.employeeId === e.id && x.kind === 'auto' && x.grantDate === g.date))
      continue
    grants.push({
      id: `lg-${nextId()}`,
      employeeId: e.id,
      grantDate: g.date,
      expireDate: expire,
      days: g.days.toFixed(1),
      usedDays: '0.0',
      remainingDays: g.days.toFixed(1),
      kind: 'auto',
      note: null,
      expired: false,
      version: 0,
    })
  }
}

export interface LeaveUse {
  date: string
  days: number
  key?: number
}

/** 取得を日付順に、その日に有効な付与の古い順に充当する */
export function allocate(grants: MockLeaveGrant[], uses: LeaveUse[]) {
  const sorted = [...grants].sort((a, b) => a.grantDate.localeCompare(b.grantDate))
  const used = new Map<string, number>()
  const shortages: LeaveUse[] = []
  for (const u of [...uses].sort((a, b) => a.date.localeCompare(b.date))) {
    let need = u.days
    for (const g of sorted) {
      if (need <= 0) break
      if (u.date < g.grantDate || u.date >= g.expireDate) continue
      const left = Number(g.days) - (used.get(g.id) ?? 0)
      if (left <= 0) continue
      const take = Math.min(left, need)
      used.set(g.id, (used.get(g.id) ?? 0) + take)
      need -= take
    }
    if (need > 0) shortages.push(u)
  }
  return { used, shortages }
}
