import { delay, http, HttpResponse } from 'msw'
import {
  checkAmountScale,
  checkVersion,
  mockError,
  scaledAmount,
  versionParam,
} from '@sorark/raku/mocks'
import type { CustomerContact, CustomerFormValues } from '@/types/customer'
import type {
  CreditLimitApplyRequest,
  CreditLimitChange,
  CreditLimitResubmitRequest,
} from '@/types/credit-limit'
import { db, system } from '@/mocks/db'
import { MESSAGES } from '@/mocks/messages'
import { jobHandlers } from '@/mocks/jobs'

const API = '*/api'

/**
 * 联系人（明细行）：与后台 CustomerContact.normalized / checkContacts 一致。
 * 同名时错误显示在重复的那一行（字段名 contacts[i].name，与后台相同）
 */
function checkContacts(request: Request, input?: CustomerContact[] | null) {
  const blank = (v?: string | null) => v?.trim() || null
  const contacts = (input ?? []).map((c) => ({
    name: c.name.trim(),
    title: blank(c.title),
    phone: blank(c.phone),
    email: blank(c.email),
  }))
  const seen = new Set<string>()
  for (const [i, c] of contacts.entries()) {
    if (seen.has(c.name))
      return mockError(request, MESSAGES.contactDuplicate, 400, `contacts[${i}].name`)
    seen.add(c.name)
  }
  return contacts
}

export const handlers = [
  // 登录、用户、角色等（框架）
  ...system.handlers,
  // 客户导出、导入（后台任务）
  ...jobHandlers,

  http.get(`${API}/dashboard/stats`, async ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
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
        { key: 'users', value: system.state.users.length, delta: 12.5 },
        { key: 'visits', value: trend.at(-1)!.visits, delta: 4.2 },
        { key: 'orders', value: trend.at(-1)!.orders, delta: -2.1 },
        { key: 'revenue', value: 28_430, delta: 8.7 },
      ],
      trend,
    })
  }),

  http.get(`${API}/customers`, async ({ request }) => {
    const denied = system.authorize(request, 'customer:view')
    if (denied) return denied
    await delay(250)
    const url = new URL(request.url)
    const page = Number(url.searchParams.get('page') ?? 1)
    const pageSize = Number(url.searchParams.get('pageSize') ?? 10)
    const keyword = url.searchParams.get('keyword')?.toLowerCase()
    const level = url.searchParams.get('level')
    const status = url.searchParams.get('status')
    const sort = url.searchParams.get('sort') // e.g. "createdAt.desc"

    let list = db.customers.filter(
      (c) =>
        (!keyword || c.name.toLowerCase().includes(keyword) || c.email.includes(keyword)) &&
        (!level || c.level === level) &&
        (!status || c.status === status),
    )
    if (sort) {
      const [field, dir] = sort.split('.') as [keyof (typeof list)[number], string]
      list = [...list].sort((a, b) => {
        const x = a[field] ?? ''
        const y = b[field] ?? ''
        return (x > y ? 1 : x < y ? -1 : 0) * (dir === 'desc' ? -1 : 1)
      })
    }
    return HttpResponse.json({
      list: list.slice((page - 1) * pageSize, page * pageSize),
      total: list.length,
      page,
      pageSize,
    })
  }),

  http.get(`${API}/customers/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'customer:view')
    if (denied) return denied
    const customer = db.customers.find((c) => c.id === params.id)
    return customer
      ? HttpResponse.json(customer)
      : mockError(request, MESSAGES.customerNotFound, 404)
  }),

  http.post(`${API}/customers`, async ({ request }) => {
    const denied = system.authorize(request, 'customer:edit')
    if (denied) return denied
    await delay(300)
    const data = (await request.json()) as CustomerFormValues
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const badAmount = checkAmountScale(request, data.creditLimit, currency)
    if (badAmount) return badAmount
    if (db.customers.some((c) => c.email === data.email)) {
      return mockError(request, MESSAGES.emailExists, 409, 'email')
    }
    const contacts = checkContacts(request, data.contacts)
    if (contacts instanceof Response) return contacts
    const customer = {
      ...data,
      contacts,
      creditLimit: scaledAmount(data.creditLimit, currency),
      currency,
      id: String(db.nextId++),
      version: 0,
      ...system.created(request),
    }
    db.customers.unshift(customer)
    system.audit(request, {
      action: 'customer.create',
      targetType: 'customer',
      targetId: customer.id,
      after: customer,
    })
    return HttpResponse.json(customer, { status: 201 })
  }),

  http.put(`${API}/customers/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'customer:edit')
    if (denied) return denied
    await delay(300)
    const data = (await request.json()) as CustomerFormValues
    const idx = db.customers.findIndex((c) => c.id === params.id)
    if (idx < 0) return mockError(request, MESSAGES.customerNotFound, 404)
    const before = db.customers[idx]
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const badAmount = checkAmountScale(request, data.creditLimit, currency)
    if (badAmount) return badAmount
    const contacts = checkContacts(request, data.contacts)
    if (contacts instanceof Response) return contacts
    db.customers[idx] = {
      ...before,
      ...data,
      contacts,
      creditLimit: scaledAmount(data.creditLimit, currency),
      currency,
      version: before.version + 1,
      ...system.touched(request),
    }
    system.audit(request, {
      action: 'customer.update',
      targetType: 'customer',
      targetId: before.id,
      before,
      after: db.customers[idx],
    })
    return HttpResponse.json(db.customers[idx])
  }),

  // 承认机制的示例：与信限度額変更申請（与后台 CreditLimitController / CreditLimitApproval 一致）
  http.post(`${API}/credit-limit-requests`, async ({ request }) => {
    const denied = system.authorize(request, 'customer:view')
    if (denied) return denied
    const body = (await request.json()) as CreditLimitApplyRequest
    const checked = checkCreditLimit(request, body.customerId, body)
    if (checked instanceof Response) return checked
    return system.submitApproval(request, 'customer.creditLimit', checked)
  }),
  http.put(`${API}/credit-limit-requests/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'customer:view')
    if (denied) return denied
    const current = system.approvalPayload(String(params.id)) as CreditLimitChange | undefined
    if (!current) return mockError(request, 'notFound', 404)
    const body = (await request.json()) as CreditLimitResubmitRequest
    const checked = checkCreditLimit(request, current.customerId, body)
    if (checked instanceof Response) return checked
    return system.resubmitApproval(request, String(params.id), body.version, checked)
  }),

  // 系统内通知示例：通知对方（顶栏铃铛）
  http.post(`${API}/customers/:id/share`, async ({ params, request }) => {
    const denied = system.authorize(request, 'customer:edit')
    if (denied) return denied
    const customer = db.customers.find((c) => c.id === params.id)
    if (!customer) return mockError(request, MESSAGES.customerNotFound, 404)
    const { userIds } = (await request.json()) as { userIds: string[]; mail?: boolean }
    const actor = system.currentUser(request)?.name ?? ''
    const notified = system.notify(request, userIds, {
      type: 'customer.shared',
      title: {
        'zh-CN': `${actor} 向你分享了客户「${customer.name}」`,
        ja: `${actor} さんが顧客「${customer.name}」を共有しました`,
        en: `${actor} shared the customer "${customer.name}" with you`,
      },
      link: `/customers?keyword=${encodeURIComponent(customer.email)}`,
    })
    return HttpResponse.json({ notified })
  }),

  http.delete(`${API}/customers/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'customer:edit')
    if (denied) return denied
    await delay(200)
    const before = db.customers.find((c) => c.id === params.id)
    const conflict = before && checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.customers = db.customers.filter((c) => c.id !== params.id)
    if (before) {
      system.audit(request, {
        action: 'customer.delete',
        targetType: 'customer',
        targetId: before.id,
        before,
      })
    }
    return new HttpResponse(null, { status: 204 })
  }),
]

/** 申请内容的校验（与后台 CreditLimitApproval.validate 一致），返回 submitApproval 的参数或错误响应 */
function checkCreditLimit(
  request: Request,
  customerId: string,
  body: { creditLimit?: string | null; currency?: string | null; reason: string },
) {
  const customer = db.customers.find((c) => c.id === customerId)
  if (!customer) return mockError(request, MESSAGES.customerNotFound, 404, 'customerId')
  const currency = system.resolveCurrency(request, body.currency)
  if (currency instanceof Response) return currency
  const scaleError = checkAmountScale(request, body.creditLimit, currency)
  if (scaleError) return scaleError
  const creditLimit = scaledAmount(body.creditLimit, currency)
  if ((creditLimit ?? null) === (customer.creditLimit ?? null) && currency === customer.currency)
    return mockError(request, MESSAGES.creditLimitUnchanged, 400, 'creditLimit')
  const payload: CreditLimitChange = {
    customerId,
    creditLimit,
    currency,
    reason: body.reason.trim(),
  }
  return {
    summary: customer.name,
    subjectKey: `customer:${customerId}`,
    payload: payload as unknown as Record<string, unknown>,
    snapshot: {
      name: customer.name,
      creditLimit: customer.creditLimit,
      currency: customer.currency,
    },
  }
}
