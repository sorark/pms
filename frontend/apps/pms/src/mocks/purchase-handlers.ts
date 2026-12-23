import { delay, http, HttpResponse } from 'msw'
import { checkAmountScale, checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, ownerTexts, system } from '@/mocks/db'
import { nextInYear } from '@/mocks/numbering'
import { MESSAGES } from '@/mocks/messages'
import { lineAmount, sumAmounts } from '@/mocks/order-data'
import { deliveredOn } from '@/mocks/delivery-handlers'
import { mockInvoicePdf } from '@/mocks/invoice-pdf'
import { marginOf, purchaseNumber, withMargin } from '@/mocks/purchase-data'
import { CONTRACT_TYPES } from '@/types/order'
import {
  paymentWarning,
  PURCHASE_APPROVAL_TYPE,
  PURCHASE_STATUSES,
  type Purchase,
  type PurchaseFormValues,
  type PurchaseLine,
  type PurchasePayload,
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
  if (
    d.contactId &&
    (!current || current.partnerId !== d.partnerId || current.contactId !== d.contactId) &&
    !db.contacts.some((c) => c.id === d.contactId && c.partnerId === d.partnerId)
  )
    return mockError(request, MESSAGES.contactNotFound, 400, 'contactId')
  const terms = ['closingDay', 'paymentMonth', 'paymentDay'] as const
  const missing = terms.filter((k) => d[k] == null)
  if (missing.length > 0 && missing.length < terms.length)
    return mockError(request, MESSAGES.paymentTermsIncomplete, 400, missing[0])
  const sales = d.salesOrderId ? db.orders.find((o) => o.id === d.salesOrderId) : undefined
  if (d.salesOrderId && !sales && current?.salesOrderId !== d.salesOrderId)
    return mockError(request, MESSAGES.orderNotFound, 400, 'salesOrderId')
  // プロジェクト：受注があれば受注のもの、なければ指定したもの（与后台 projectOf 相同）
  if (sales && d.projectId && d.projectId !== sales.projectId)
    return mockError(request, MESSAGES.purchaseOrderProject, 400, 'projectId')
  if (
    !d.salesOrderId &&
    d.projectId &&
    current?.projectId !== d.projectId &&
    !db.projects.some((p) => p.id === d.projectId)
  )
    return mockError(request, MESSAGES.projectNotFound, 400, 'projectId')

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

/** プロジェクト ID → 応答のプロジェクト（番号・名称） */
export function projectRef(id?: string | null) {
  const p = id ? db.projects.find((x) => x.id === id) : undefined
  return { projectId: id ?? null, project: p ? { code: p.number, name: p.name } : null }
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
  const contact = d.contactId ? db.contacts.find((c) => c.id === d.contactId) : undefined
  return {
    partnerId: d.partnerId,
    partner: partner ? { code: partner.code, name: partner.name } : null,
    contactId: d.contactId ?? null,
    contactName: contact?.name ?? null,
    closingDay: d.closingDay ?? null,
    paymentMonth: d.paymentMonth ?? null,
    paymentDay: d.paymentDay ?? null,
    paymentWarning: paymentWarning(d.closingDay, d.paymentMonth, d.paymentDay),
    salesOrderId: d.salesOrderId ?? null,
    salesOrder: sales ? { code: sales.number, name: sales.title } : null,
    ...projectRef(sales ? sales.projectId : d.salesOrderId ? current?.projectId : d.projectId),
    title: d.title,
    contractType: d.contractType,
    status: d.status,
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

const subjectKey = (id: string) => `purchase:${id}`
const activeApproval = (id: string) => system.activeApproval(PURCHASE_APPROVAL_TYPE, subjectKey(id))

/** 响应：進行中の承認申請・最後の送付日 */
const present = (p: Purchase): Purchase => {
  const approval = p.status === 'draft' ? activeApproval(p.id) : undefined
  return {
    ...p,
    approval: approval ? { id: approval.id, status: approval.status } : null,
    deliveredOn: deliveredOn('purchase-orders', p.id),
  }
}

/** 注文書に載る内容（与后台 PurchaseOrder.Header.essential と明細の内容（ID 以外）相同） */
const essential = (p: Purchase) =>
  JSON.stringify([
    p.partnerId,
    p.contactId ?? null,
    p.salesOrderId ?? null,
    p.title,
    p.contractType,
    p.startDate,
    p.endDate,
    p.currency,
    Number(p.amount),
    p.closingDay ?? null,
    p.paymentMonth ?? null,
    p.paymentDay ?? null,
    p.lines.map((l) => [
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
      l.salesLineId ?? null,
      l.note ?? null,
    ]),
  ])

const approvalSummary = (p: Purchase) => `${p.number} ${p.partner?.name ?? ''} ${p.title}`

/** 承認されたとき（与后台 PurchaseService.approved 相同）：発注済み、発注日は下書きで入力した日（なければ承認日） */
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())

/** 下書きに入力した発注日（過去の発注の後日登録用）。今日より後は不可 */
function draftOrderDate(request: Request, data: PurchaseFormValues) {
  if (data.orderDate && data.orderDate > today())
    return mockError(request, MESSAGES.purchaseOrderDateFuture, 400, 'orderDate')
  return data.orderDate ?? null
}

export function approvePurchase(payload: PurchasePayload, request: Request, applicantId: string) {
  const before = findPurchase(payload.purchaseId)
  if (!before || before.status !== 'draft' || before.version !== payload.purchaseVersion)
    return mockError(request, MESSAGES.approvalTargetChanged, 409)
  const touched = system.touched(request)
  const purchase: Purchase = {
    ...before,
    status: 'ordered',
    orderDate: before.orderDate ?? today(),
    orderedAt: touched.updatedAt,
    orderedByName: system.state.users.find((u) => u.id === applicantId)?.name ?? null,
    version: before.version + 1,
    ...touched,
  }
  db.purchases = db.purchases.map((o) => (o.id === before.id ? purchase : o))
  system.audit(request, {
    action: 'purchase.approve',
    targetType: 'purchase',
    targetId: purchase.id,
    before,
    after: purchase,
  })
}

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
    const [partnerId, salesOrderId, projectId, deptId, ownerId, from, to] = [
      'partnerId',
      'salesOrderId',
      'projectId',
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
        (!projectId || o.projectId === projectId) &&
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
      list: list.slice((page - 1) * pageSize, page * pageSize).map(present),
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
      ? HttpResponse.json(present(purchase))
      : mockError(request, MESSAGES.purchaseNotFound, 404)
  }),
  http.get(`${API}/purchase-orders/:id/pdf`, ({ params, request }) => {
    const denied = system.authorize(request, 'purchase:view')
    if (denied) return denied
    const p = findPurchase(params.id)
    if (!p) return mockError(request, MESSAGES.purchaseNotFound, 404)
    const pdf = mockInvoicePdf([
      p.status === 'draft' ? 'PURCHASE ORDER (DRAFT)' : 'PURCHASE ORDER',
      `No. ${p.number}`,
      `Amount ${p.amount} ${p.currency} (excl. tax)`,
      'Mock PDF: the real layout is generated by the backend.',
    ])
    return new HttpResponse(pdf, { headers: { 'Content-Type': 'application/pdf' } })
  }),
  http.post(`${API}/purchase-orders/:id/approval`, async ({ params, request }) => {
    const denied = system.authorize(request, 'purchase:edit')
    if (denied) return denied
    await delay(200)
    const body = (await request.json()) as { version: number }
    const p = findPurchase(params.id)
    if (!p) return mockError(request, MESSAGES.purchaseNotFound, 404)
    const conflict = checkVersion(request, p, body)
    if (conflict) return conflict
    if (p.status !== 'draft') return mockError(request, MESSAGES.purchaseNotDraft, 409)
    const payload: PurchasePayload = { purchaseId: p.id, purchaseVersion: p.version }
    return system.submitApproval(request, PURCHASE_APPROVAL_TYPE, {
      summary: approvalSummary(p),
      payload: { ...payload },
      subjectKey: subjectKey(p.id),
    })
  }),
  // 差し戻し後の再申請：修正後の最新の発注で申請し直す
  http.put(`${API}/purchase-orders/approvals/:approvalId`, async ({ params, request }) => {
    const denied = system.authorize(request, 'purchase:edit')
    if (denied) return denied
    await delay(200)
    const body = (await request.json()) as { version: number }
    const current = system.approvalPayload(String(params.approvalId)) as PurchasePayload | undefined
    const p = current && findPurchase(current.purchaseId)
    if (!p) return mockError(request, MESSAGES.purchaseNotFound, 404)
    if (p.status !== 'draft') return mockError(request, MESSAGES.purchaseNotDraft, 409)
    return system.resubmitApproval(request, String(params.approvalId), body.version, {
      summary: approvalSummary(p),
      payload: { purchaseId: p.id, purchaseVersion: p.version },
    })
  }),
  http.post(`${API}/purchase-orders`, async ({ request }) => {
    const denied = system.authorize(request, 'purchase:edit')
    if (denied) return denied
    await delay(200)
    const body = (await request.json()) as PurchaseFormValues
    // 発注済みにするのは承認
    if (body.status !== 'draft')
      return mockError(request, MESSAGES.purchaseNeedsApproval, 400, 'status')
    // 支払条件が空のときは発注先の設定
    const partner = db.partners.find((x) => x.id === body.partnerId)
    const data =
      body.closingDay == null && body.paymentMonth == null && body.paymentDay == null && partner
        ? {
            ...body,
            closingDay: partner.closingDay ?? null,
            paymentMonth: partner.paymentMonth ?? null,
            paymentDay: partner.paymentDay ?? null,
          }
        : body
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = await validate(request, data, currency)
    if (invalid) return invalid
    const orderDate = draftOrderDate(request, data)
    if (orderDate instanceof Response) return orderDate
    const purchase: Purchase = {
      ...toPurchase(data, currency),
      orderDate,
      orderedAt: null,
      orderedByName: null,
      approval: null,
      deliveredOn: null,
      id: `po-new-${db.nextId++}`,
      number: purchaseNumber(
        nextInYear(
          db.purchases.map((p) => p.number),
          'H',
          orderDate ?? data.startDate,
        ),
        orderDate ?? data.startDate,
      ),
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
    return HttpResponse.json(present(purchase), { status: 201 })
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
    if (before.status === 'cancelled') return mockError(request, MESSAGES.purchaseCancelled, 409)
    if (activeApproval(before.id)?.status === 'pending')
      return mockError(request, MESSAGES.purchaseInApproval, 409)
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = await validate(request, data, currency, before)
    if (invalid) return invalid
    // 状態の規則（与后台 PurchaseService.update 相同）
    const next = { ...before, ...toPurchase(data, currency, before) }
    let status = data.status
    let orderDate = before.orderDate
    if (before.status === 'draft') {
      if (status !== 'draft' && status !== 'cancelled')
        return mockError(request, MESSAGES.purchaseNeedsApproval, 400, 'status')
      const entered = draftOrderDate(request, data)
      if (entered instanceof Response) return entered
      orderDate = entered
    } else if (
      status !== 'cancelled' &&
      (status === 'draft' || essential(next) !== essential(before))
    ) {
      status = 'draft'
      orderDate = null
    }
    const purchase: Purchase = {
      ...next,
      status,
      orderDate,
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
    return HttpResponse.json(present(purchase))
  }),
  http.delete(`${API}/purchase-orders/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'purchase:edit')
    if (denied) return denied
    const before = findPurchase(params.id)
    if (!before) return mockError(request, MESSAGES.purchaseNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    if (activeApproval(before.id)) return mockError(request, MESSAGES.purchaseInApproval, 409)
    // 仕入を登録した発注は削除できない（与后台相同）
    if (db.supplierBills.some((b) => b.purchaseOrderId === before.id))
      return mockError(request, MESSAGES.purchaseHasBills, 409)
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
