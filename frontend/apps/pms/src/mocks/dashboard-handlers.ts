import { http, HttpResponse } from 'msw'
import { system } from '@/mocks/db'
import { tokyoToday } from '@/mocks/invoice-data'
import type { Dashboard } from '@/types/dashboard'
import type { Expense } from '@/types/expense'
import type { LeaveDetail } from '@/types/leave'
import type { WorkMonth } from '@/types/worktime'

const API = '*/api'

const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

const shift = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}

/** 同じ mock の別の API を本人の権限で呼ぶ（作業表・経費・年休は各 mock の計算をそのまま使う） */
async function call<T>(request: Request, path: string): Promise<T | null> {
  const res = await fetch(new URL(`/api${path}`, request.url), {
    headers: {
      Authorization: request.headers.get('Authorization') ?? '',
      'Accept-Language': request.headers.get('Accept-Language') ?? '',
    },
  })
  return res.ok ? ((await res.json()) as T) : null
}

async function me(request: Request, today: string): Promise<Dashboard['me']> {
  const month = today.slice(0, 7)
  const last = await call<WorkMonth>(request, `/work-months/mine?month=${shift(month, -1)}`)
  const current = await call<WorkMonth>(request, `/work-months/mine?month=${month}`)
  if (!last || !current) return null
  const worktime = [last, current]
    .filter((w, i) => i === 1 || w.status !== 'approved')
    .map((w) => ({ month: w.month, status: w.status, totalHours: w.totalHours }))
  const mine = await call<{ list: Expense[] }>(request, '/expenses?mine=true&page=1&pageSize=100')
  const count = (s: Expense['status']) => mine?.list.filter((e) => e.status === s).length ?? 0
  const detail = await call<LeaveDetail>(request, '/leaves/me')
  let leave: NonNullable<Dashboard['me']>['leave'] = null
  if (detail?.eligible) {
    const limit = addDays(today, 90)
    const soon = detail.grants.filter(
      (g) => !g.expired && Number(g.remainingDays) > 0 && g.expireDate < limit,
    )
    leave = {
      remaining: detail.balance.remaining,
      expiring: String(soon.reduce((s, g) => s + Number(g.remainingDays), 0)),
      expireDate: soon.map((g) => g.expireDate).sort()[0] ?? null,
    }
  }
  return {
    worktime,
    expenses: {
      open: count('open'),
      returned: count('returned'),
      pending: count('pending'),
      approved: count('approved'),
      confirmed: count('confirmed'),
    },
    leave,
  }
}

/** ホーム（与后台 DashboardService 一致） */
export const dashboardHandlers = [
  http.get(`${API}/dashboard`, async ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const today = tokyoToday()
    return HttpResponse.json({ me: await me(request, today) } satisfies Dashboard)
  }),
]
