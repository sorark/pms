import { http, HttpResponse } from 'msw'
import { db, system } from '@/mocks/db'
import { tokyoToday } from '@/mocks/invoice-data'
import { unbilledOrders } from '@/mocks/invoice-handlers'
import { sumAmounts } from '@/mocks/order-data'
import { receivableSummary } from '@/mocks/receivable-handlers'
import type { Dashboard } from '@/types/dashboard'
import type { Expense } from '@/types/expense'
import type { LeaveDetail } from '@/types/leave'
import type { WorkMonth } from '@/types/worktime'

const API = '*/api'

const can = (request: Request, permission: string) => system.authorize(request, permission) === null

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

function countAmounts(list: { currency: string; amount: string }[]) {
  const currencies = [...new Set(list.map((o) => o.currency))].sort()
  return currencies.map((currency) => {
    const items = list.filter((o) => o.currency === currency)
    return { currency, count: items.length, amount: sumAmounts(items.map((o) => o.amount)) }
  })
}

/** ホーム（与后台 DashboardService 一致） */
export const dashboardHandlers = [
  http.get(`${API}/dashboard`, async ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const today = tokyoToday()
    const month = today.slice(0, 7)
    let orders: Dashboard['orders'] = null
    if (can(request, 'order:view')) {
      const until = addDays(today, 60)
      const expiring = db.orders
        .filter((o) => o.status === 'ordered' && o.endDate >= today && o.endDate <= until)
        .sort((a, b) => a.endDate.localeCompare(b.endDate) || a.number.localeCompare(b.number))
      orders = {
        expiring: expiring.slice(0, 10).map((o) => ({
          id: o.id,
          number: o.number,
          title: o.title,
          partnerName: o.partner?.name ?? '',
          endDate: o.endDate,
          renewed: db.orders.some(
            (n) =>
              n.id !== o.id &&
              n.projectId === o.projectId &&
              n.status !== 'lost' &&
              n.status !== 'cancelled' &&
              n.startDate > o.endDate,
          ),
        })),
        expiringCount: expiring.length,
        newThisMonth: countAmounts(
          db.orders.filter(
            (o) =>
              (o.status === 'ordered' || o.status === 'completed') &&
              o.orderDate?.startsWith(month),
          ),
        ),
        prospects: countAmounts(db.orders.filter((o) => o.status === 'prospect')),
      }
    }
    let billing: Dashboard['billing'] = null
    if (can(request, 'invoice:view')) {
      billing = {
        unbilled: [shift(month, -1), month].map((m) => ({ month: m, orders: unbilledOrders(m) })),
        receivables: receivableSummary().totals.map((t) => ({
          currency: t.currency,
          invoiceCount: t.invoiceCount,
          total: t.aging.total,
          overdue: sumAmounts([t.aging.overdue30, t.aging.overdue60, t.aging.overdueOver60]),
        })),
      }
    }
    return HttpResponse.json({ me: await me(request, today), orders, billing } satisfies Dashboard)
  }),
]
