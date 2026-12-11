import { delay, http, HttpResponse } from 'msw'
import { checkAmountScale, checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, ownerTexts, system } from '@/mocks/db'
import { MESSAGES } from '@/mocks/messages'
import { lineAmount, sumAmounts } from '@/mocks/order-data'
import { marginOf, purchaseNumber, withMargin } from '@/mocks/purchase-data'
import { CONTRACT_TYPES } from '@/types/order'
import {
  NEEDS_PURCHASE_DATE,
  PURCHASE_STATUSES,
  type Purchase,
  type PurchaseFormValues,
  type PurchaseLine,
} from '@/types/purchase'

const API = '*/api'

const field = (i: number, name: string) => `lines[${i}].${name}`

async function amountScaleError(
  request: Request,
  amount: string | null | undefined,
  currency: string,
  name: string,
) {
  const res = checkAmountScale(request, amount, currency)
  if (!res) return null
  const body = (await res.json()) as { message: string; code: string }
  return HttpResponse.json({ ...body, fieldErrors: { [name]: body.message } }, { status: 400 })
}

/** 业务规则检查（与后台 PurchaseService.validate 相同）。current 为空表示新建 */
async function validate(
  request: Request,
  d: PurchaseFormValues,
  currency: string,
  current?: Purchase,
) {
  if (!current || current.partnerId !== d.partnerId) {
    const partner = db.partners.find((p) => p.id === d.partnerId)
    if (!partner) return mockError(request, MESSAGES.partnerNotFound, 400, 'partnerId')
    if (!partner.supplier) return mockError(request, MESSAGES.partnerNotSupplier, 400, 'partnerId')
  }
  if ((!current || current.deptId !== d.deptId) && !db.depts.some((x) => x.id === d.deptId))
    return mockError(request, MESSAGES.deptNotFound, 400, 'deptId')
  if ((!current || current.ownerId !== d.ownerId) && !db.employees.some((e) => e.id === d.ownerId))
    return mockError(request, MESSAGES.employeeNotFound, 400, 'ownerId')
  if (d.endDate < d.startDate)
    return mockError(request, MESSAGES.orderEndBeforeStart, 400, 'endDate')
  if (NEEDS_PURCHASE_DATE.includes(d.status) && !d.orderDate)
    return mockError(request, MESSAGES.purchaseDateRequired, 400, 'orderDate')
  const sales = d.salesOrderId ? db.orders.find((o) => o.id === d.salesOrderId) : undefined
  if (d.salesOrderId && !sales && current?.salesOrderId !== d.salesOrderId)
    return mockError(request, MESSAGES.orderNotFound, 400, 'salesOrderId')

  const known = new Set(current?.lines.map((l) => l.employeeId) ?? [])
  for (const [i, l] of d.lines.entries()) {
    if (
      l.employeeId &&
      !known.has(l.employeeId) &&
      !db.employees.some((e) => e.id === l.employeeId)
    )
      return mockError(request, MESSAGES.employeeNotFound, 400, field(i, 'employeeId'))
    if (l.salesLineId) {
      if (!d.salesOrderId)
        return mockError(request, MESSAGES.salesLineWithoutOrder, 400, field(i, 'salesLineId'))
      if (!sales?.lines.some((x) => x.id === l.salesLineId))
        return mockError(request, MESSAGES.salesLineNotFound, 400, field(i, 'salesLineId'))
    }
    const start = l.startDate ?? d.startDate
    const end = l.endDate ?? d.endDate
    if (l.startDate && (start < d.startDate || start > d.endDate))
      return mockError(request, MESSAGES.linePeriodOutside, 400, field(i, 'startDate'))
    if (l.endDate && (end < d.startDate || end > d.endDate))
      return mockError(request, MESSAGES.linePeriodOutside, 400, field(i, 'endDate'))
    if (end < start)
      return mockError(request, MESSAGES.orderEndBeforeStart, 400, field(i, 'endDate'))
    if (l.settlement === 'range') {
      if (l.unit !== 'month')
        return mockError(request, MESSAGES.settlementMonthOnly, 400, field(i, 'settlement'))
      for (const key of ['lowerHours', 'upperHours', 'excessRate', 'deductionRate'] as const)
        if (!l[key]) return mockError(request, MESSAGES.required, 400, field(i, key))
      if (Number(l.upperHours) <= Number(l.lowerHours))
        return mockError(request, MESSAGES.settlementHours, 400, field(i, 'upperHours'))
    }
    for (const key of ['unitPrice', 'excessRate', 'deductionRate'] as const) {
      const error = await amountScaleError(request, l[key], currency, field(i, key))
      if (error) return error
    }
  }
  const knownFiles = new Set(current?.files.map((f) => f.id) ?? [])
  const added = (d.files ?? []).filter((id) => !knownFiles.has(id))
  if (added.some((id) => !system.state.files.has(id)))
    return mockError(request, MESSAGES.fileNotFound, 400, 'files')
  return null
}

/** 请求 → 発注（与后台 PurchaseService.lines / responses 相同） */
function toPurchase(d: PurchaseFormValues, currency: string, current?: Purchase) {
  const ids = new Set(current?.lines.map((l) => l.id) ?? [])
  const used = new Set<string>()
  const employee = (id?: string | null) => {
    const e = id ? db.employees.find((x) => x.id === id) : undefined
    return e ? { code: e.code, name: e.name } : null
  }
  const sales = d.salesOrderId ? db.orders.find((o) => o.id === d.salesOrderId) : undefined
  const lines: PurchaseLine[] = d.lines.map((l) => {
    const keep = l.id && ids.has(l.id) && !used.has(l.id)
    if (keep) used.add(l.id!)
    const range = l.settlement === 'range'
    return withMargin(
      {
        id: keep ? l.id! : `pl-new-${db.nextId++}`,
        item: l.item,
        employeeId: l.employeeId ?? null,
        employee: employee(l.employeeId),
        unit: l.unit,
        unitPrice: l.unitPrice,
        quantity: String(Number(l.quantity)),
        amount: lineAmount(l.unitPrice, l.quantity),
        startDate: l.startDate ?? null,
        endDate: l.endDate ?? null,
        settlement: l.settlement,
        lowerHours: range && l.lowerHours ? String(Number(l.lowerHours)) : null,
        upperHours: range && l.upperHours ? String(Number(l.upperHours)) : null,
        excessRate: range ? (l.excessRate ?? null) : null,
        deductionRate: range ? (l.deductionRate ?? null) : null,
        salesLineId: l.salesLineId ?? null,
        salesLine: null,
        margin: null,
        marginRate: null,
        note: l.note ?? null,
      },
      sales,
    )
  })
  const partner = db.partners.find((p) => p.id === d.partnerId)
  const dept = db.depts.find((x) => x.id === d.deptId)
  const files = (d.files ?? [])
    .map((id) => system.state.files.get(id)?.info)
    .filter((f) => f !== undefined)
  return {
    partnerId: d.partnerId,
    partner: partner ? { code: partner.code, name: partner.name } : null,
    salesOrderId: d.salesOrderId ?? null,
    salesOrder: sales ? { code: sales.number, name: sales.title } : null,
    title: d.title,
    contractType: d.contractType,
    status: d.status,
    orderDate: d.orderDate ?? null,
    startDate: d.startDate,
    endDate: d.endDate,
    deptId: d.deptId,
    dept: dept ? { code: dept.code, name: dept.name } : null,
    ownerId: d.ownerId,
    owner: employee(d.ownerId),
    currency,
    amount: sumAmounts(lines.map((l) => l.amount)),
    lines,
    files,
    note: d.note ?? null,
  }
}

const findPurchase = (id: unknown) => db.purchases.find((o) => o.id === id)

/** 発注（与后台 PurchaseController 相同的接口与检查） */
export const purchaseHandlers = [
  http.get(`${API}/purchase-orders/margin`, ({ request }) => {
    const denied =
      system.authorize(request, 'purchase:view') ?? system.authorize(request, 'order:view')
    if (denied) return denied
    const id = new URL(request.url).searchParams.get('salesOrderId')
    const order = db.orders.find((o) => o.id === id)
    if (!order) return mockError(request, MESSAGES.orderNotFound, 404)
    return HttpResponse.json(marginOf(order, db.purchases))
  }),
  http.get(`${API}/purchase-orders`, async ({ request }) => {
    const denied = system.authorize(request, 'purchase:view')
    if (denied) return denied
    await delay(200)
    const url = new URL(request.url)
    const q = (name: string) => url.searchParams.get(name) || undefined
    const page = Number(q('page') ?? 1)
    const pageSize = Number(q('pageSize') ?? 10)
    const keyword = q('keyword')?.toLowerCase()
    const status = q('status')
    const contractType = q('contractType')
    if (
      (status && !(PURCHASE_STATUSES as readonly string[]).includes(status)) ||
      (contractType && !(CONTRACT_TYPES as readonly string[]).includes(contractType))
    )
      return mockError(request, MESSAGES.badRequest, 400)
    const [partnerId, salesOrderId, deptId, ownerId, from, to] = [
      'partnerId',
      'salesOrderId',
      'deptId',
      'ownerId',
      'from',
      'to',
    ].map(q)
    let list = db.purchases.filter((o) => {
      const partner = db.partners.find((p) => p.id === o.partnerId)
      return (
        (!keyword ||
          [
            o.number,
            o.title,
            o.salesOrder?.code,
            partner?.code,
            partner?.name,
            partner?.nameKana,
            partner?.shortName,
            ...ownerTexts(o.ownerId),
          ]
            .filter((v): v is string => !!v)
            .some((v) => v.toLowerCase().includes(keyword))) &&
        (!partnerId || o.partnerId === partnerId) &&
        (!salesOrderId || o.salesOrderId === salesOrderId) &&
        (!status || o.status === status) &&
        (!contractType || o.contractType === contractType) &&
        (!deptId || o.deptId === deptId) &&
        (!ownerId || o.ownerId === ownerId) &&
        (!from || o.endDate >= from) &&
        (!to || o.startDate <= to)
      )
    })
    const [key, dir] = (q('sort') ?? 'number.desc').split('.') as [keyof Purchase, string]
    const value = (o: Purchase) => (key === 'amount' ? Number(o.amount) : String(o[key] ?? ''))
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
  http.get(`${API}/purchase-orders/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'purchase:view')
    if (denied) return denied
    const purchase = findPurchase(params.id)
    return purchase
      ? HttpResponse.json(purchase)
      : mockError(request, MESSAGES.purchaseNotFound, 404)
  }),
  http.post(`${API}/purchase-orders`, async ({ request }) => {
    const denied = system.authorize(request, 'purchase:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as PurchaseFormValues
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = await validate(request, data, currency)
    if (invalid) return invalid
    const purchase: Purchase = {
      ...toPurchase(data, currency),
      id: `po-new-${db.nextId++}`,
      number: purchaseNumber(db.nextPurchaseNo++),
      version: 0,
      ...system.created(request),
    }
    db.purchases.push(purchase)
    system.audit(request, {
      action: 'purchase.create',
      targetType: 'purchase',
      targetId: purchase.id,
      after: purchase,
    })
    return HttpResponse.json(purchase, { status: 201 })
  }),
  http.put(`${API}/purchase-orders/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'purchase:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as PurchaseFormValues
    const before = findPurchase(params.id)
    if (!before) return mockError(request, MESSAGES.purchaseNotFound, 404)
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = await validate(request, data, currency, before)
    if (invalid) return invalid
    const purchase: Purchase = {
      ...before,
      ...toPurchase(data, currency, before),
      version: before.version + 1,
      ...system.touched(request),
    }
    db.purchases = db.purchases.map((o) => (o.id === before.id ? purchase : o))
    system.audit(request, {
      action: 'purchase.update',
      targetType: 'purchase',
      targetId: purchase.id,
      before,
      after: purchase,
    })
    return HttpResponse.json(purchase)
  }),
  http.delete(`${API}/purchase-orders/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'purchase:edit')
    if (denied) return denied
    const before = findPurchase(params.id)
    if (!before) return mockError(request, MESSAGES.purchaseNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.purchases = db.purchases.filter((o) => o.id !== before.id)
    system.audit(request, {
      action: 'purchase.delete',
      targetType: 'purchase',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
]
