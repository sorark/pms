import { delay, http, HttpResponse } from 'msw'
import type { UserFormValues } from '@/types/user'
import { ACCOUNTS, db } from '@/mocks/db'
import { serverMessage, type MessageKey } from '@/mocks/messages'

const API = '*/api'
const tokenOf = (username: string) => `mock-token-${username}`

function currentAccount(request: Request) {
  const token = request.headers.get('Authorization')?.replace('Bearer ', '')
  return Object.values(ACCOUNTS).find((a) => tokenOf(a.user.username) === token)
}

const fail = (request: Request, key: MessageKey, status: number) =>
  HttpResponse.json({ message: serverMessage(request, key) }, { status })
const unauthorized = (request: Request) => fail(request, 'sessionExpired', 401)

export const handlers = [
  http.post(`${API}/auth/login`, async ({ request }) => {
    await delay(300)
    const { username, password } = (await request.json()) as { username: string; password: string }
    const account = ACCOUNTS[username]
    if (!account || account.password !== password) {
      return fail(request, 'badCredentials', 400)
    }
    return HttpResponse.json({ token: tokenOf(username), user: account.user })
  }),

  http.get(`${API}/auth/me`, ({ request }) => {
    const account = currentAccount(request)
    return account ? HttpResponse.json(account.user) : unauthorized(request)
  }),

  http.post(`${API}/auth/logout`, () => new HttpResponse(null, { status: 204 })),

  http.get(`${API}/dashboard/stats`, async ({ request }) => {
    if (!currentAccount(request)) return unauthorized(request)
    await delay(200)
    const trend = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(Date.now() - (13 - i) * 86_400_000)
      return {
        date: `${d.getMonth() + 1}/${d.getDate()}`,
        visits: 800 + Math.round(Math.sin(i / 2) * 200 + i * 30),
        orders: 120 + Math.round(Math.cos(i / 3) * 40 + i * 6),
      }
    })
    return HttpResponse.json({
      cards: [
        { key: 'users', value: db.users.length, delta: 12.5 },
        { key: 'visits', value: trend.at(-1)!.visits, delta: 4.2 },
        { key: 'orders', value: trend.at(-1)!.orders, delta: -2.1 },
        { key: 'revenue', value: 28_430, delta: 8.7 },
      ],
      trend,
    })
  }),

  http.get(`${API}/users`, async ({ request }) => {
    if (!currentAccount(request)) return unauthorized(request)
    await delay(250)
    const url = new URL(request.url)
    const page = Number(url.searchParams.get('page') ?? 1)
    const pageSize = Number(url.searchParams.get('pageSize') ?? 10)
    const keyword = url.searchParams.get('keyword')?.toLowerCase()
    const role = url.searchParams.get('role')
    const status = url.searchParams.get('status')
    const sort = url.searchParams.get('sort') // e.g. "createdAt.desc"

    let list = db.users.filter(
      (u) =>
        (!keyword || u.name.toLowerCase().includes(keyword) || u.email.includes(keyword)) &&
        (!role || u.role === role) &&
        (!status || u.status === status),
    )
    if (sort) {
      const [field, dir] = sort.split('.') as [keyof (typeof list)[number], string]
      list = [...list].sort(
        (a, b) =>
          (a[field] > b[field] ? 1 : a[field] < b[field] ? -1 : 0) * (dir === 'desc' ? -1 : 1),
      )
    }
    return HttpResponse.json({
      list: list.slice((page - 1) * pageSize, page * pageSize),
      total: list.length,
      page,
      pageSize,
    })
  }),

  http.get(`${API}/users/:id`, ({ params, request }) => {
    if (!currentAccount(request)) return unauthorized(request)
    const user = db.users.find((u) => u.id === params.id)
    return user ? HttpResponse.json(user) : fail(request, 'userNotFound', 404)
  }),

  http.post(`${API}/users`, async ({ request }) => {
    const account = currentAccount(request)
    if (!account) return unauthorized(request)
    if (!account.user.permissions.includes('*')) return fail(request, 'forbidden', 403)
    await delay(300)
    const data = (await request.json()) as UserFormValues
    if (db.users.some((u) => u.email === data.email)) return fail(request, 'emailExists', 409)
    const user = { ...data, id: String(db.nextId++), createdAt: new Date().toISOString() }
    db.users.unshift(user)
    return HttpResponse.json(user, { status: 201 })
  }),

  http.put(`${API}/users/:id`, async ({ params, request }) => {
    const account = currentAccount(request)
    if (!account) return unauthorized(request)
    if (!account.user.permissions.includes('*')) return fail(request, 'forbidden', 403)
    await delay(300)
    const data = (await request.json()) as UserFormValues
    const idx = db.users.findIndex((u) => u.id === params.id)
    if (idx < 0) return fail(request, 'userNotFound', 404)
    db.users[idx] = { ...db.users[idx], ...data }
    return HttpResponse.json(db.users[idx])
  }),

  http.delete(`${API}/users/:id`, async ({ params, request }) => {
    const account = currentAccount(request)
    if (!account) return unauthorized(request)
    if (!account.user.permissions.includes('*')) return fail(request, 'forbidden', 403)
    await delay(200)
    db.users = db.users.filter((u) => u.id !== params.id)
    return new HttpResponse(null, { status: 204 })
  }),
]
