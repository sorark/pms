import { delay, http, HttpResponse } from 'msw'
import { checkAmountScale, checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, system } from '@/mocks/db'
import { applyPayments, paymentStatusOf, tokyoToday } from '@/mocks/invoice-data'
import { MESSAGES } from '@/mocks/messages'
import { sumAmounts } from '@/mocks/order-data'
import type { Invoice } from '@/types/invoice'
import type { OpenInvoice, Payment, PaymentFormValues } from '@/types/payment'

const API = '*/api'

const field = (i: number, name: string) => `allocations[${i}].${name}`

type Localized = (typeof MESSAGES)['paymentOverBalance']
const fill = (m: Localized, arg: string): Localized => ({
  'zh-CN': m['zh-CN'].replace('{0}', arg),
  ja: m.ja.replace('{0}', arg),
  en: m.en.replace('{0}', arg),
})

const findPayment = (id: unknown) => db.payments.find((p) => p.id === id)

/** この入金の消込で請求書ごとに入金済みになった額 */
const settledBy = (p?: Payment) =>
  new Map(
    (p?.allocations ?? []).map((a) => [a.invoiceId, Number(a.amount) + Number(a.fee)] as const),
  )

/** 请求書の入金済み額（全入金の消込から） */
const paidOf = (invoiceId: string) =>
  Number(
    applyPayments(
      db.invoices.filter((i) => i.id === invoiceId),
      db.payments,
    )[0]?.paidAmount ?? 0,
  )

/** 响应：消込先の請求書の表示と残高（この入金の消込を戻した額）を最新にする */
function present(p: Payment): Payment {
  const allocations = p.allocations.map((a) => {
    const inv = db.invoices.find((i) => i.id === a.invoiceId)
    const balance = inv
      ? String(Number(inv.total) - paidOf(inv.id) + Number(a.amount) + Number(a.fee))
      : '0'
    return {
      ...a,
      invoiceNumber: inv?.number ?? null,
      invoiceTitle: inv?.title ?? '',
      billingMonth: inv?.billingMonth ?? '',
      dueDate: inv?.dueDate ?? a.dueDate,
      invoiceTotal: inv?.total ?? '0',
      balance,
    }
  })
  const allocated = sumAmounts(p.allocations.map((a) => a.amount))
  return {
    ...p,
    allocations,
    allocatedAmount: allocated,
    unallocatedAmount: String(Number(p.amount) - Number(allocated)),
  }
}

async function scaleError(
  request: Request,
  amount: string | null | undefined,
  currency: string,
  name: string,
) {
  const res = checkAmountScale(request, amount, currency)
  if (!res) return null
  const body = (await res.json()) as { message: string }
  return HttpResponse.json({ ...body, fieldErrors: { [name]: body.message } }, { status: 400 })
}

/** 业务规则检查（与后台 PaymentService.build 相同）。current 为空表示新建 */
async function validate(
  request: Request,
  d: PaymentFormValues,
  currency: string,
  current?: Payment,
) {
  if (!current || current.partnerId !== d.partnerId) {
    const partner = db.partners.find((p) => p.id === d.partnerId)
    if (!partner) return mockError(request, MESSAGES.partnerNotFound, 400, 'partnerId')
    if (!partner.customer) return mockError(request, MESSAGES.partnerNotCustomer, 400, 'partnerId')
  }
  const amountError = await scaleError(request, d.amount, currency, 'amount')
  if (amountError) return amountError
  const own = settledBy(current)
  const seen = new Set<string>()
  let allocated = 0
  for (const [i, a] of d.allocations.entries()) {
    const fee = a.fee ?? '0'
    const inv = db.invoices.find((x) => x.id === a.invoiceId)
    if (!inv || inv.partnerId !== d.partnerId || inv.status !== 'issued')
      return mockError(request, MESSAGES.paymentInvoiceNotOpen, 400, field(i, 'invoiceId'))
    if (inv.currency !== currency)
      return mockError(request, MESSAGES.paymentCurrency, 400, field(i, 'invoiceId'))
    if (seen.has(a.invoiceId))
      return mockError(request, MESSAGES.paymentInvoiceDuplicated, 400, field(i, 'invoiceId'))
    seen.add(a.invoiceId)
    for (const [value, name] of [
      [a.amount, 'amount'],
      [fee, 'fee'],
    ] as const) {
      const error = await scaleError(request, value, currency, field(i, name))
      if (error) return error
    }
    const settled = Number(a.amount) + Number(fee)
    if (settled <= 0)
      return mockError(request, MESSAGES.paymentAllocationZero, 400, field(i, 'amount'))
    const balance = Number(inv.total) - paidOf(inv.id) + (own.get(inv.id) ?? 0)
    if (settled > balance)
      return mockError(
        request,
        fill(MESSAGES.paymentOverBalance, String(balance)),
        400,
        field(i, 'amount'),
      )
    allocated += Number(a.amount)
  }
  if (allocated > Number(d.amount))
    return mockError(request, MESSAGES.paymentOverAllocated, 400, 'allocations')
  return null
}

function toPayment(d: PaymentFormValues, currency: string) {
  const partner = db.partners.find((p) => p.id === d.partnerId)
  return {
    partnerId: d.partnerId,
    partner: partner ? { code: partner.code, name: partner.name } : null,
    paymentDate: d.paymentDate,
    amount: String(Number(d.amount)),
    currency,
    method: d.method,
    note: d.note ?? null,
    allocations: d.allocations.map((a) => ({
      invoiceId: a.invoiceId,
      invoiceNumber: null,
      invoiceTitle: '',
      billingMonth: '',
      dueDate: '',
      invoiceTotal: '0',
      balance: '0',
      amount: String(Number(a.amount)),
      fee: String(Number(a.fee ?? '0')),
    })),
  }
}

/** 入金・消込（与后台 PaymentController 相同的接口与检查） */
export const paymentHandlers = [
  http.get(`${API}/payments/open-invoices`, ({ request }) => {
    const denied = system.authorize(request, 'payment:edit')
    if (denied) return denied
    const url = new URL(request.url)
    const partnerId = url.searchParams.get('partnerId')
    const own = settledBy(findPayment(url.searchParams.get('paymentId')))
    const today = tokyoToday()
    const result: OpenInvoice[] = applyPayments(db.invoices, db.payments)
      .filter((i) => i.partnerId === partnerId && i.status === 'issued')
      .sort(
        (a, b) =>
          a.dueDate.localeCompare(b.dueDate) || (a.number ?? '').localeCompare(b.number ?? ''),
      )
      .flatMap((i: Invoice) => {
        const paid = Number(i.paidAmount) - (own.get(i.id) ?? 0)
        const balance = Number(i.total) - paid
        if (balance <= 0 && !own.has(i.id)) return []
        return [
          {
            id: i.id,
            number: i.number ?? '',
            title: i.title,
            billingMonth: i.billingMonth,
            dueDate: i.dueDate,
            currency: i.currency,
            total: i.total,
            balance: String(balance),
            paymentStatus: paymentStatusOf(String(paid), i.total),
            overdue: balance > 0 && i.dueDate < today,
          },
        ]
      })
    return HttpResponse.json(result)
  }),
  http.get(`${API}/payments`, async ({ request }) => {
    const denied = system.authorize(request, 'invoice:view')
    if (denied) return denied
    await delay(200)
    const url = new URL(request.url)
    const q = (name: string) => url.searchParams.get(name) || undefined
    const page = Number(q('page') ?? 1)
    const pageSize = Number(q('pageSize') ?? 10)
    const keyword = q('keyword')?.toLowerCase()
    const [partnerId, from, to, unallocated] = ['partnerId', 'from', 'to', 'unallocated'].map(q)
    let list = db.payments.map(present).filter((p) => {
      const partner = db.partners.find((x) => x.id === p.partnerId)
      return (
        (!keyword ||
          [partner?.code, partner?.name, partner?.nameKana, partner?.shortName, p.note]
            .filter((v): v is string => !!v)
            .some((v) => v.toLowerCase().includes(keyword))) &&
        (!partnerId || p.partnerId === partnerId) &&
        (!from || p.paymentDate >= from) &&
        (!to || p.paymentDate <= to) &&
        (unallocated !== 'true' || Number(p.unallocatedAmount) > 0)
      )
    })
    const [key, dir] = (q('sort') ?? 'paymentDate.desc').split('.') as [keyof Payment, string]
    const value = (p: Payment) => (key === 'amount' ? Number(p.amount) : String(p[key] ?? ''))
    list = [...list].sort((a, b) => {
      const x = value(a)
      const y = value(b)
      return (x > y ? 1 : x < y ? -1 : a.id.localeCompare(b.id)) * (dir === 'desc' ? -1 : 1)
    })
    return HttpResponse.json({
      list: list.slice((page - 1) * pageSize, page * pageSize),
      total: list.length,
      page,
      pageSize,
    })
  }),
  http.get(`${API}/payments/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'invoice:view')
    if (denied) return denied
    const payment = findPayment(params.id)
    return payment
      ? HttpResponse.json(present(payment))
      : mockError(request, MESSAGES.paymentNotFound, 404)
  }),
  http.post(`${API}/payments`, async ({ request }) => {
    const denied = system.authorize(request, 'payment:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as PaymentFormValues
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = await validate(request, data, currency)
    if (invalid) return invalid
    const payment: Payment = present({
      ...toPayment(data, currency),
      id: `pay-new-${db.nextId++}`,
      allocatedAmount: '0',
      unallocatedAmount: '0',
      version: 0,
      ...system.created(request),
    })
    db.payments.push(payment)
    system.audit(request, {
      action: 'payment.create',
      targetType: 'payment',
      targetId: payment.id,
      after: payment,
    })
    return HttpResponse.json(present(payment), { status: 201 })
  }),
  http.put(`${API}/payments/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payment:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as PaymentFormValues
    const before = findPayment(params.id)
    if (!before) return mockError(request, MESSAGES.paymentNotFound, 404)
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = await validate(request, data, currency, before)
    if (invalid) return invalid
    const payment: Payment = {
      ...before,
      ...toPayment(data, currency),
      version: before.version + 1,
      ...system.touched(request),
    }
    db.payments = db.payments.map((p) => (p.id === before.id ? payment : p))
    system.audit(request, {
      action: 'payment.update',
      targetType: 'payment',
      targetId: payment.id,
      before,
      after: payment,
    })
    return HttpResponse.json(present(payment))
  }),
  http.delete(`${API}/payments/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'payment:edit')
    if (denied) return denied
    const before = findPayment(params.id)
    if (!before) return mockError(request, MESSAGES.paymentNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.payments = db.payments.filter((p) => p.id !== before.id)
    system.audit(request, {
      action: 'payment.delete',
      targetType: 'payment',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
]
