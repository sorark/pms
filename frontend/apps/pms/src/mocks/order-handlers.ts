import { costLines } from './expense-data'
import { delay, http, HttpResponse } from 'msw'
import { checkAmountScale, checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, ownerTexts, system } from '@/mocks/db'
import { nextInYear } from '@/mocks/numbering'
import { MESSAGES } from '@/mocks/messages'
import { lineAmount, orderNumber, sumAmounts } from '@/mocks/order-data'
import {
  CONTRACT_TYPES,
  NEEDS_ORDER_DATE,
  ORDER_APPROVAL_TYPE,
  ORDER_STATUSES,
  type Order,
  type OrderFormValues,
  type OrderLine,
  type OrderPayload,
} from '@/types/order'

const API = '*/api'

const field = (i: number, name: string) => `lines[${i}].${name}`

/** 金額の小数位（与后台 OrderService.requireScale 相同：错误显示在该项下） */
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

/** 业务规则检查（与后台 OrderService.validate 相同）。current 为空表示新建 */
async function validate(request: Request, d: OrderFormValues, currency: string, current?: Order) {
  if (!d.projectId) return mockError(request, MESSAGES.required, 400, 'projectId')
  if (!current || current.partnerId !== d.partnerId) {
    const partner = db.partners.find((p) => p.id === d.partnerId)
    if (!partner) return mockError(request, MESSAGES.partnerNotFound, 400, 'partnerId')
    if (!partner.customer) return mockError(request, MESSAGES.partnerNotCustomer, 400, 'partnerId')
  }
  if ((!current || current.deptId !== d.deptId) && !db.depts.some((x) => x.id === d.deptId))
    return mockError(request, MESSAGES.deptNotFound, 400, 'deptId')
  if ((!current || current.ownerId !== d.ownerId) && !db.employees.some((e) => e.id === d.ownerId))
    return mockError(request, MESSAGES.employeeNotFound, 400, 'ownerId')
  if (d.endDate < d.startDate)
    return mockError(request, MESSAGES.orderEndBeforeStart, 400, 'endDate')
  if (NEEDS_ORDER_DATE.includes(d.status) && !d.orderDate)
    return mockError(request, MESSAGES.orderDateRequired, 400, 'orderDate')
  // プロジェクト：顧客などの検査の後（与后台相同）。社内は不可、顧客はプロジェクトの顧客と同じ
  if (!current || current.projectId !== d.projectId || current.partnerId !== d.partnerId) {
    const project = db.projects.find((p) => p.id === d.projectId)
    if (!project) return mockError(request, MESSAGES.projectNotFound, 400, 'projectId')
    if (project.type === 'internal')
      return mockError(request, MESSAGES.orderProjectInternal, 400, 'projectId')
    if (project.partnerId !== d.partnerId)
      return mockError(request, MESSAGES.orderProjectPartner, 400, 'partnerId')
  }

  const known = new Set(current?.lines.map((l) => l.employeeId) ?? [])
  for (const [i, l] of d.lines.entries()) {
    if (
      l.employeeId &&
      !known.has(l.employeeId) &&
      !db.employees.some((e) => e.id === l.employeeId)
    )
      return mockError(request, MESSAGES.employeeNotFound, 400, field(i, 'employeeId'))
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

/** 请求 → 受注（明細金額・合計を計算し、既存の明細 ID を引き継ぐ）。与后台 OrderService.lines 相同 */
function toOrder(d: OrderFormValues, currency: string, current?: Order) {
  const ids = new Set(current?.lines.map((l) => l.id) ?? [])
  const used = new Set<string>()
  const employee = (id?: string | null) => {
    const e = id ? db.employees.find((x) => x.id === id) : undefined
    return e ? { code: e.code, name: e.name } : null
  }
  const lines: OrderLine[] = d.lines.map((l) => {
    const keep = l.id && ids.has(l.id) && !used.has(l.id)
    if (keep) used.add(l.id!)
    const range = l.settlement === 'range'
    return {
      id: keep ? l.id! : `ol-new-${db.nextId++}`,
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
      note: l.note ?? null,
    }
  })
  const partner = db.partners.find((p) => p.id === d.partnerId)
  const project = db.projects.find((p) => p.id === d.projectId)
  const dept = db.depts.find((x) => x.id === d.deptId)
  const files = (d.files ?? [])
    .map((id) => system.state.files.get(id)?.info)
    .filter((f) => f !== undefined)
  return {
    projectId: d.projectId,
    project: project ? { code: project.number, name: project.name } : null,
    partnerId: d.partnerId,
    partner: partner ? { code: partner.code, name: partner.name } : null,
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
    customerOrderNo: d.customerOrderNo ?? null,
    currency,
    amount: sumAmounts(lines.map((l) => l.amount)),
    lines,
    files,
    note: d.note ?? null,
  }
}

const findOrder = (id: unknown) => db.orders.find((o) => o.id === id)

const subjectKey = (id: string) => `order:${id}`
const activeApproval = (id: string) => system.activeApproval(ORDER_APPROVAL_TYPE, subjectKey(id))

/** 响应：進行中の承認申請 */
const present = (o: Order): Order => {
  const approval = o.status === 'prospect' ? activeApproval(o.id) : undefined
  return { ...o, approval: approval ? { id: approval.id, status: approval.status } : null }
}

/** 承認の対象になる内容（与后台 SalesOrder.Header.essential と明細の内容（ID 以外）相同） */
const essential = (o: Order) =>
  JSON.stringify([
    o.partnerId,
    o.contractType,
    o.startDate,
    o.endDate,
    o.currency,
    Number(o.amount),
    o.lines.map((l) => [
      l.item,
      l.employeeId ?? null,
      l.unit,
      Number(l.unitPrice),
      Number(l.quantity),
      l.startDate ?? null,
      l.endDate ?? null,
      l.settlement,
      l.lowerHours == null ? null : Number(l.lowerHours),
      l.upperHours == null ? null : Number(l.upperHours),
      l.excessRate == null ? null : Number(l.excessRate),
      l.deductionRate == null ? null : Number(l.deductionRate),
      l.note ?? null,
    ]),
  ])

const approvalSummary = (o: Order) => `${o.number} ${o.partner?.name ?? ''} ${o.title}`
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())

/** 承認されたとき（与后台 OrderService.approved 相同）：申請後に変更・削除されていたら受注にしない。受注日が空なら承認日 */
export function approveOrder(payload: OrderPayload, request: Request) {
  const before = findOrder(payload.orderId)
  if (!before || before.status !== 'prospect' || before.version !== payload.orderVersion)
    return mockError(request, MESSAGES.approvalTargetChanged, 409)
  const order: Order = {
    ...before,
    status: 'ordered',
    orderDate: before.orderDate ?? today(),
    version: before.version + 1,
    ...system.touched(request),
  }
  db.orders = db.orders.map((o) => (o.id === before.id ? order : o))
  system.audit(request, {
    action: 'order.approve',
    targetType: 'order',
    targetId: order.id,
    before,
    after: order,
  })
}

/** 受注（与后台 OrderController 相同的接口与检查） */
export const orderHandlers = [
  http.get(`${API}/orders`, async ({ request }) => {
    const denied = system.authorize(request, 'order:view')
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
      (status && !(ORDER_STATUSES as readonly string[]).includes(status)) ||
      (contractType && !(CONTRACT_TYPES as readonly string[]).includes(contractType))
    )
      return mockError(request, MESSAGES.badRequest, 400)
    const [projectId, partnerId, deptId, ownerId, from, to] = [
      'projectId',
      'partnerId',
      'deptId',
      'ownerId',
      'from',
      'to',
    ].map(q)
    let list = db.orders.filter((o) => {
      const partner = db.partners.find((p) => p.id === o.partnerId)
      return (
        (!keyword ||
          [
            o.number,
            o.title,
            o.customerOrderNo,
            partner?.code,
            partner?.name,
            partner?.nameKana,
            partner?.shortName,
            // 営業担当（社员的编码・姓名・假名）也能搜到：与后台 OrderService 相同
            ...ownerTexts(o.ownerId),
          ]
            .filter((v): v is string => !!v)
            .some((v) => v.toLowerCase().includes(keyword))) &&
        (!projectId || o.projectId === projectId) &&
        (!partnerId || o.partnerId === partnerId) &&
        (!status || o.status === status) &&
        (!contractType || o.contractType === contractType) &&
        (!deptId || o.deptId === deptId) &&
        (!ownerId || o.ownerId === ownerId) &&
        // 受注期間が指定範囲と重なる
        (!from || o.endDate >= from) &&
        (!to || o.startDate <= to)
      )
    })
    const [key, dir] = (q('sort') ?? 'number.desc').split('.') as [keyof Order, string]
    const value = (o: Order) => (key === 'amount' ? Number(o.amount) : String(o[key] ?? ''))
    list = [...list].sort((a, b) => {
      const x = value(a)
      const y = value(b)
      return (x > y ? 1 : x < y ? -1 : a.id.localeCompare(b.id)) * (dir === 'desc' ? -1 : 1)
    })
    return HttpResponse.json({
      list: list.slice((page - 1) * pageSize, page * pageSize).map(present),
      total: list.length,
      page,
      pageSize,
    })
  }),
  http.get(`${API}/orders/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'order:view')
    if (denied) return denied
    const order = findOrder(params.id)
    return order
      ? HttpResponse.json(present(order))
      : mockError(request, MESSAGES.orderNotFound, 404)
  }),
  http.post(`${API}/orders`, async ({ request }) => {
    const denied = system.authorize(request, 'order:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as OrderFormValues
    // 受注・完了にするのは承認（見込み → 申請 → 承認）
    if (NEEDS_ORDER_DATE.includes(data.status))
      return mockError(request, MESSAGES.orderNeedsApproval, 400, 'status')
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = await validate(request, data, currency)
    if (invalid) return invalid
    const order: Order = {
      ...toOrder(data, currency),
      id: `o-new-${db.nextId++}`,
      number: orderNumber(
        nextInYear(
          db.orders.map((o) => o.number),
          'J',
          data.orderDate ?? data.startDate,
        ),
        data.orderDate ?? data.startDate,
      ),
      version: 0,
      ...system.created(request),
    }
    db.orders.push(order)
    system.audit(request, {
      action: 'order.create',
      targetType: 'order',
      targetId: order.id,
      after: order,
    })
    return HttpResponse.json(present(order), { status: 201 })
  }),
  http.put(`${API}/orders/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'order:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as OrderFormValues
    const before = findOrder(params.id)
    if (!before) return mockError(request, MESSAGES.orderNotFound, 404)
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    if (activeApproval(before.id)?.status === 'pending')
      return mockError(request, MESSAGES.orderInApproval, 409)
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = await validate(request, data, currency, before)
    if (invalid) return invalid
    // 状態の規則（与后台 OrderService.update 相同）
    const next = { ...before, ...toOrder(data, currency, before) }
    let status = data.status
    if (!NEEDS_ORDER_DATE.includes(before.status)) {
      if (NEEDS_ORDER_DATE.includes(status))
        return mockError(request, MESSAGES.orderNeedsApproval, 400, 'status')
    } else if (NEEDS_ORDER_DATE.includes(status) && essential(next) !== essential(before)) {
      status = 'prospect'
    }
    const order: Order = {
      ...next,
      status,
      version: before.version + 1,
      ...system.touched(request),
    }
    db.orders = db.orders.map((o) => (o.id === before.id ? order : o))
    // 発注のプロジェクトは受注のプロジェクトに合わせる（与后台 OrderService.update 相同）
    if (order.projectId !== before.projectId) {
      const p = db.projects.find((x) => x.id === order.projectId)
      db.purchases = db.purchases.map((po) =>
        po.salesOrderId === order.id
          ? {
              ...po,
              projectId: order.projectId,
              project: p ? { code: p.number, name: p.name } : null,
            }
          : po,
      )
    }
    system.audit(request, {
      action: 'order.update',
      targetType: 'order',
      targetId: order.id,
      before,
      after: order,
    })
    return HttpResponse.json(present(order))
  }),
  http.delete(`${API}/orders/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'order:edit')
    if (denied) return denied
    const before = findOrder(params.id)
    if (!before) return mockError(request, MESSAGES.orderNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    if (activeApproval(before.id)) return mockError(request, MESSAGES.orderInApproval, 409)
    if (db.invoices.some((i) => i.orderId === before.id))
      return mockError(request, MESSAGES.orderHasInvoices, 409)
    if (db.purchases.some((p) => p.salesOrderId === before.id))
      return mockError(request, MESSAGES.orderHasPurchases, 409)
    if (db.expenses.some((c) => costLines(c).some((l) => l.orderId === before.id)))
      return mockError(request, MESSAGES.orderHasExpenses, 409)
    db.orders = db.orders.filter((o) => o.id !== before.id)
    system.audit(request, {
      action: 'order.delete',
      targetType: 'order',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
  http.post(`${API}/orders/:id/approval`, async ({ params, request }) => {
    const denied = system.authorize(request, 'order:edit')
    if (denied) return denied
    await delay(200)
    const body = (await request.json()) as { version: number }
    const o = findOrder(params.id)
    if (!o) return mockError(request, MESSAGES.orderNotFound, 404)
    const conflict = checkVersion(request, o, body)
    if (conflict) return conflict
    if (o.status !== 'prospect') return mockError(request, MESSAGES.orderNotProspect, 409)
    const payload: OrderPayload = { orderId: o.id, orderVersion: o.version }
    return system.submitApproval(request, ORDER_APPROVAL_TYPE, {
      summary: approvalSummary(o),
      payload: { ...payload },
      subjectKey: subjectKey(o.id),
    })
  }),
  // 差し戻し後の再申請：修正後の最新の受注で申請し直す
  http.put(`${API}/orders/approvals/:approvalId`, async ({ params, request }) => {
    const denied = system.authorize(request, 'order:edit')
    if (denied) return denied
    await delay(200)
    const body = (await request.json()) as { version: number }
    const current = system.approvalPayload(String(params.approvalId)) as OrderPayload | undefined
    const o = current && findOrder(current.orderId)
    if (!o) return mockError(request, MESSAGES.orderNotFound, 404)
    if (o.status !== 'prospect') return mockError(request, MESSAGES.orderNotProspect, 409)
    return system.resubmitApproval(request, String(params.approvalId), body.version, {
      summary: approvalSummary(o),
      payload: { orderId: o.id, orderVersion: o.version },
    })
  }),
]
