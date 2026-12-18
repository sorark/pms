import { approvedHoursIn } from '@/mocks/worktime-data'
import { delay, http, HttpResponse } from 'msw'
import { checkAmountScale, checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, system } from '@/mocks/db'
import {
  billableLines,
  applyPayments,
  computeInvoice,
  generateRequest,
  invoicedLineIds,
  type InvoiceContext,
} from '@/mocks/invoice-data'
import {
  fill,
  ISSUE_TYPE,
  issueError,
  issueSubject,
  type IssuePayload,
} from '@/mocks/invoice-issue'
import { deliveredOn } from '@/mocks/delivery-handlers'
import { mockInvoicePdf } from '@/mocks/invoice-pdf'
import { MESSAGES } from '@/mocks/messages'
import { sumAmounts } from '@/mocks/order-data'
import type { CompanyFormValues } from '@/types/company'
import {
  INVOICE_STATUSES,
  MONTH_PATTERN,
  PAYMENT_FILTERS,
  type Invoice,
  type InvoiceFormValues,
} from '@/types/invoice'

const API = '*/api'

const field = (i: number, name: string) => `lines[${i}].${name}`
const ctx = (): InvoiceContext => db
const employeeName = (id: string) => db.employees.find((e) => e.id === id)?.name ?? null

/** 业务规则检查（与后台 InvoiceService.build 相同）。current 为空表示新建 */
async function validate(
  request: Request,
  d: InvoiceFormValues,
  currency: string,
  current?: Invoice,
) {
  const partnerChanged = !current || current.partnerId !== d.partnerId
  const partner = db.partners.find((p) => p.id === d.partnerId)
  if (partnerChanged) {
    if (!partner) return mockError(request, MESSAGES.partnerNotFound, 400, 'partnerId')
    if (!partner.customer) return mockError(request, MESSAGES.partnerNotCustomer, 400, 'partnerId')
  }
  if (
    d.contactId &&
    (partnerChanged || d.contactId !== current?.contactId) &&
    !db.contacts.some((c) => c.id === d.contactId && c.partnerId === d.partnerId)
  )
    return mockError(request, MESSAGES.contactNotFound, 400, 'contactId')
  const order = d.orderId ? db.orders.find((o) => o.id === d.orderId) : undefined
  if (d.orderId) {
    if (!order) return mockError(request, MESSAGES.orderNotFound, 400, 'orderId')
    if (order.partnerId !== d.partnerId)
      return mockError(request, MESSAGES.invoiceOrderPartner, 400, 'orderId')
    if (
      (!current || current.orderId !== d.orderId) &&
      order.status !== 'ordered' &&
      order.status !== 'completed'
    )
      return mockError(request, MESSAGES.invoiceOrderStatus, 400, 'orderId')
    if (order.currency !== currency)
      return mockError(request, MESSAGES.invoiceCurrency, 400, 'currency')
  }
  const linked = new Set<string>()
  for (const [i, l] of d.lines.entries()) {
    if (l.orderLineId) {
      if (!order?.lines.some((x) => x.id === l.orderLineId))
        return mockError(request, MESSAGES.invoiceOrderLineNotFound, 400, field(i, 'orderLineId'))
      if (linked.has(l.orderLineId))
        return mockError(request, MESSAGES.invoiceLineDuplicated, 400, field(i, 'orderLineId'))
      linked.add(l.orderLineId)
    }
    const scale = checkAmountScale(request, l.unitPrice, currency)
    if (scale) {
      const body = (await scale.json()) as { message: string }
      return HttpResponse.json(
        { ...body, fieldErrors: { [field(i, 'unitPrice')]: body.message } },
        { status: 400 },
      )
    }
  }
  return null
}

/** 計算後の検査：支払期限・請求済みの明細（与后台 build の後半と同じ順） */
function validateComputed(
  request: Request,
  inv: Pick<Invoice, 'dueDate' | 'invoiceDate' | 'billingMonth' | 'lines'>,
  self?: string,
) {
  if (inv.dueDate < inv.invoiceDate)
    return mockError(request, MESSAGES.invoiceDueBeforeDate, 400, 'dueDate')
  const taken = invoicedLineIds(ctx(), inv.billingMonth, self)
  const i = inv.lines.findIndex((l) => l.orderLineId && taken.has(l.orderLineId))
  if (i >= 0)
    return mockError(
      request,
      fill(MESSAGES.invoiceLineInvoiced, inv.billingMonth),
      409,
      field(i, 'orderLineId'),
    )
  return null
}

const findInvoice = (id: unknown) => db.invoices.find((i) => i.id === id)
/** 响应：入金状況・期限超過を今日の日付で計算 */
const present = (inv: Invoice): Invoice => {
  const approval =
    inv.status === 'draft' ? system.activeApproval(ISSUE_TYPE, issueSubject(inv.id)) : undefined
  const approved = approvedHoursIn(db.workMonths, inv.billingMonth)
  const paid = applyPayments([inv], db.payments)[0]
  return {
    ...paid,
    lines: paid.lines.map((l) => ({ ...l, approvedHours: approved(l.orderLineId) })),
    approval: approval ? { id: approval.id, status: approval.status } : null,
    deliveredOn: inv.status === 'draft' ? null : deliveredOn('invoices', inv.id),
  }
}
const activeApproval = (id: string) => system.activeApproval(ISSUE_TYPE, issueSubject(id))

function replace(next: Invoice) {
  db.invoices = db.invoices.map((i) => (i.id === next.id ? next : i))
}

/** 申請一覧の概要：対象月 取引先 件名（后台 InvoiceService.issueSummary） */
function issueSummary(inv: Invoice) {
  const partner = db.partners.find((p) => p.id === inv.partnerId)
  return `${inv.billingMonth} ${partner?.name ?? ''} ${inv.title}`
}

/** 取消の通知：営業担当（受注の担当者、受注がなければ取引先の自社担当）のアカウントへ。操作した本人には送らない */
function notifyCancelled(request: Request, inv: Invoice) {
  const order = inv.orderId ? db.orders.find((o) => o.id === inv.orderId) : undefined
  const ownerId = order?.ownerId ?? db.partners.find((p) => p.id === inv.partnerId)?.ownerId
  const userId = db.employees.find((e) => e.id === ownerId)?.userId
  if (!userId || userId === system.currentUser(request)?.id) return
  const args = `${inv.number}（${inv.title}）`
  system.notify(request, [userId], {
    type: 'invoice.cancelled',
    title: {
      'zh-CN': `请求书 ${args}已取消：${inv.cancelReason}`,
      ja: `請求書 ${args}が取消されました：${inv.cancelReason}`,
      en: `Invoice ${inv.number} (${inv.title}) was cancelled: ${inv.cancelReason}`,
    },
    link: `/invoices/${inv.id}`,
  })
}

/** 請求していない明細がある受注の件数（ホーム、与后台 DashboardService.billing 一致） */
export function unbilledOrders(month: string) {
  const invoiced = invoicedLineIds(ctx(), month)
  return db.orders
    .filter((o) => o.status === 'ordered')
    .filter((o) => {
      const lines = billableLines(o, month)
      return lines.length > 0 && lines.some((l) => !invoiced.has(l.id))
    }).length
}

/** 請求書・自社情報（与后台 InvoiceController / CompanyController 相同的接口与检查） */
export const invoiceHandlers = [
  http.get(`${API}/invoices/candidates`, ({ request }) => {
    const denied = system.authorize(request, 'invoice:edit')
    if (denied) return denied
    const month = new URL(request.url).searchParams.get('month') ?? ''
    if (!MONTH_PATTERN.test(month)) return mockError(request, MESSAGES.badRequest, 400)
    const invoiced = invoicedLineIds(ctx(), month)
    const result = db.orders
      .filter((o) => o.status === 'ordered')
      .sort((a, b) => a.number.localeCompare(b.number))
      .flatMap((o) => {
        const lines = billableLines(o, month)
        if (!lines.length) return []
        const owner = db.employees.find((e) => e.id === o.ownerId)
        return [
          {
            orderId: o.id,
            number: o.number,
            title: o.title,
            partnerId: o.partnerId,
            partner: o.partner,
            customerOrderNo: o.customerOrderNo,
            owner: owner ? { code: owner.code, name: owner.name } : null,
            billableLines: lines.length,
            invoicedLines: lines.filter((l) => invoiced.has(l.id)).length,
          },
        ]
      })
    return HttpResponse.json(result)
  }),
  http.post(`${API}/invoices/generate`, async ({ request }) => {
    const denied = system.authorize(request, 'invoice:edit')
    if (denied) return denied
    await delay(200)
    const { month, orderIds } = (await request.json()) as { month: string; orderIds: string[] }
    if (!MONTH_PATTERN.test(month)) return mockError(request, MESSAGES.badRequest, 400)
    const created: Invoice[] = []
    for (const id of [...new Set(orderIds)]) {
      const order = db.orders.find((o) => o.id === id)
      if (!order) return mockError(request, MESSAGES.orderNotFound, 400, 'orderIds')
      if (order.status !== 'ordered')
        return mockError(request, MESSAGES.invoiceOrderStatus, 400, 'orderIds')
      const r = generateRequest(
        ctx(),
        order,
        month,
        employeeName,
        approvedHoursIn(db.workMonths, month),
      )
      if (!r) continue
      const invoice: Invoice = {
        ...computeInvoice(ctx(), r),
        id: `inv-new-${db.nextId++}`,
        number: null,
        status: 'draft',
        issuedAt: null,
        issuedByName: null,
        version: 0,
        ...system.created(request),
      }
      db.invoices.push(invoice)
      created.push(invoice)
    }
    return HttpResponse.json(created.map(present))
  }),
  http.get(`${API}/invoices/order-billing`, ({ request }) => {
    const denied = system.authorize(request, 'invoice:view')
    if (denied) return denied
    const orderId = new URL(request.url).searchParams.get('orderId')
    const order = db.orders.find((o) => o.id === orderId)
    if (!order) return mockError(request, MESSAGES.orderNotFound, 404)
    const sum = (status: Invoice['status']) =>
      sumAmounts(
        db.invoices
          .filter((i) => i.orderId === order.id && i.status === status)
          .map((i) => i.subtotal),
      )
    const issued = sum('issued')
    const remaining = String(Number(order.amount) - Number(issued))
    return HttpResponse.json({
      currency: order.currency,
      orderAmount: order.amount,
      issuedAmount: issued,
      draftAmount: sum('draft'),
      remainingAmount: remaining,
      over: Number(remaining) < 0,
      paidAmount: sumAmounts(
        applyPayments(db.invoices, db.payments)
          .filter((i) => i.orderId === order.id && i.status === 'issued')
          .map((i) => i.paidAmount),
      ),
    })
  }),
  http.get(`${API}/invoices`, async ({ request }) => {
    const denied = system.authorize(request, 'invoice:view')
    if (denied) return denied
    await delay(200)
    const url = new URL(request.url)
    const q = (name: string) => url.searchParams.get(name) || undefined
    const page = Number(q('page') ?? 1)
    const pageSize = Number(q('pageSize') ?? 10)
    const keyword = q('keyword')?.toLowerCase()
    const [month, partnerId, orderId, status, payment] = [
      'month',
      'partnerId',
      'orderId',
      'status',
      'payment',
    ].map(q)
    if (
      (status && !(INVOICE_STATUSES as readonly string[]).includes(status)) ||
      (payment && !(PAYMENT_FILTERS as readonly string[]).includes(payment)) ||
      (month && !MONTH_PATTERN.test(month))
    )
      return mockError(request, MESSAGES.badRequest, 400)
    let list = applyPayments(db.invoices, db.payments).filter((i) => {
      const partner = db.partners.find((p) => p.id === i.partnerId)
      return (
        (!keyword ||
          [
            i.number,
            i.title,
            partner?.code,
            partner?.name,
            partner?.nameKana,
            partner?.shortName,
            i.order?.number,
          ]
            .filter((v): v is string => !!v)
            .some((v) => v.toLowerCase().includes(keyword))) &&
        (!month || i.billingMonth === month) &&
        (!partnerId || i.partnerId === partnerId) &&
        (!orderId || i.orderId === orderId) &&
        (!status || i.status === status) &&
        (!payment ||
          (payment === 'overdue'
            ? i.overdue
            : payment === 'outstanding'
              ? i.paymentStatus === 'unpaid' || i.paymentStatus === 'partial'
              : i.paymentStatus === payment))
      )
    })
    const [key, dir] = (q('sort') ?? 'billingMonth.desc').split('.') as [keyof Invoice, string]
    const value = (i: Invoice) =>
      key === 'total' || key === 'paidAmount' ? Number(i[key]) : String(i[key] ?? '')
    list = [...list].sort((a, b) => {
      const x = value(a)
      const y = value(b)
      return (x > y ? 1 : x < y ? -1 : a.id.localeCompare(b.id)) * (dir === 'desc' ? -1 : 1)
    })
    return HttpResponse.json({
      list: list.slice((page - 1) * pageSize, page * pageSize).map((i) => ({
        ...i,
        deliveredOn: i.status === 'draft' ? null : deliveredOn('invoices', i.id),
      })),
      total: list.length,
      page,
      pageSize,
    })
  }),
  http.get(`${API}/invoices/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'invoice:view')
    if (denied) return denied
    const invoice = findInvoice(params.id)
    return invoice
      ? HttpResponse.json(present(invoice))
      : mockError(request, MESSAGES.invoiceNotFound, 404)
  }),
  http.get(`${API}/invoices/:id/pdf`, ({ params, request }) => {
    const denied = system.authorize(request, 'invoice:view')
    if (denied) return denied
    const invoice = findInvoice(params.id)
    if (!invoice) return mockError(request, MESSAGES.invoiceNotFound, 404)
    const i = present(invoice)
    const pdf = mockInvoicePdf([
      i.status === 'draft' ? 'INVOICE (DRAFT)' : 'INVOICE',
      `No. ${i.number ?? '-'}`,
      `Total ${i.total} ${i.currency}`,
      'Mock PDF: the real layout is generated by the backend.',
    ])
    return new HttpResponse(pdf, { headers: { 'Content-Type': 'application/pdf' } })
  }),
  http.post(`${API}/invoices`, async ({ request }) => {
    const denied = system.authorize(request, 'invoice:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as InvoiceFormValues
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = await validate(request, data, currency)
    if (invalid) return invalid
    const computed = computeInvoice(ctx(), { ...data, currency })
    const error = validateComputed(request, computed)
    if (error) return error
    const invoice: Invoice = {
      ...computed,
      id: `inv-new-${db.nextId++}`,
      number: null,
      status: 'draft',
      issuedAt: null,
      issuedByName: null,
      version: 0,
      ...system.created(request),
    }
    db.invoices.push(invoice)
    system.audit(request, {
      action: 'invoice.create',
      targetType: 'invoice',
      targetId: invoice.id,
      after: invoice,
    })
    return HttpResponse.json(present(invoice), { status: 201 })
  }),
  http.put(`${API}/invoices/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'invoice:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as InvoiceFormValues
    const before = findInvoice(params.id)
    if (!before) return mockError(request, MESSAGES.invoiceNotFound, 404)
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    if (before.status !== 'draft') return mockError(request, MESSAGES.invoiceNotDraft, 409)
    // 承認中は変更できない（差し戻し後は修正して再申請する）
    if (activeApproval(before.id)?.status === 'pending')
      return mockError(request, MESSAGES.invoiceInApproval, 409)
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = await validate(request, data, currency, before)
    if (invalid) return invalid
    const computed = computeInvoice(ctx(), { ...data, currency }, before)
    const error = validateComputed(request, computed, before.id)
    if (error) return error
    const invoice: Invoice = {
      ...before,
      ...computed,
      version: before.version + 1,
      ...system.touched(request),
    }
    replace(invoice)
    system.audit(request, {
      action: 'invoice.update',
      targetType: 'invoice',
      targetId: invoice.id,
      before,
      after: invoice,
    })
    return HttpResponse.json(present(invoice))
  }),
  http.delete(`${API}/invoices/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'invoice:edit')
    if (denied) return denied
    const before = findInvoice(params.id)
    if (!before) return mockError(request, MESSAGES.invoiceNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    if (before.status !== 'draft') return mockError(request, MESSAGES.invoiceNotDraft, 409)
    if (activeApproval(before.id)) return mockError(request, MESSAGES.invoiceInApproval, 409)
    db.invoices = db.invoices.filter((i) => i.id !== before.id)
    system.audit(request, {
      action: 'invoice.delete',
      targetType: 'invoice',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
  // 確定申請（承認・差し戻し等は框架の /api/approvals）
  http.post(`${API}/invoices/issue-requests`, async ({ request }) => {
    const denied = system.authorize(request, 'invoice:edit')
    if (denied) return denied
    await delay(200)
    const body = (await request.json()) as { invoiceId: string; version: number }
    const invoice = findInvoice(body.invoiceId)
    if (!invoice) return mockError(request, MESSAGES.invoiceNotFound, 404)
    const conflict = checkVersion(request, invoice, body)
    if (conflict) return conflict
    if (invoice.status !== 'draft') return mockError(request, MESSAGES.invoiceNotDraft, 409)
    const error = issueError(request, ctx(), invoice)
    if (error) return error
    const payload: IssuePayload = { invoiceId: invoice.id, invoiceVersion: invoice.version }
    return system.submitApproval(request, ISSUE_TYPE, {
      summary: issueSummary(invoice),
      payload: { ...payload },
      subjectKey: issueSubject(invoice.id),
    })
  }),
  // 差し戻し後の再申請：修正後の最新の請求書で申請し直す
  http.put(`${API}/invoices/issue-requests/:approvalId`, async ({ params, request }) => {
    const denied = system.authorize(request, 'invoice:edit')
    if (denied) return denied
    await delay(200)
    const body = (await request.json()) as { version: number }
    const current = system.approvalPayload(String(params.approvalId)) as IssuePayload | undefined
    const invoice = current && findInvoice(current.invoiceId)
    if (!invoice) return mockError(request, MESSAGES.invoiceNotFound, 404)
    if (invoice.status !== 'draft') return mockError(request, MESSAGES.invoiceNotDraft, 409)
    const error = issueError(request, ctx(), invoice)
    if (error) return error
    return system.resubmitApproval(request, String(params.approvalId), body.version, {
      summary: issueSummary(invoice),
      payload: { invoiceId: invoice.id, invoiceVersion: invoice.version },
    })
  }),
  http.post(`${API}/invoices/:id/cancel`, async ({ params, request }) => {
    const denied = system.authorize(request, 'invoice:issue')
    if (denied) return denied
    const body = (await request.json()) as { version: number; reason?: string }
    const reason = body.reason?.trim()
    if (!reason) return mockError(request, MESSAGES.required, 400, 'reason')
    const before = findInvoice(params.id)
    if (!before) return mockError(request, MESSAGES.invoiceNotFound, 404)
    const conflict = checkVersion(request, before, body)
    if (conflict) return conflict
    if (before.status !== 'issued') return mockError(request, MESSAGES.invoiceNotIssued, 409)
    if (Number(present(before).paidAmount) !== 0)
      return mockError(request, MESSAGES.invoiceHasPayments, 409)
    const touched = system.touched(request)
    const invoice: Invoice = {
      ...before,
      status: 'cancelled',
      cancelReason: reason,
      cancelledAt: touched.updatedAt,
      cancelledByName: touched.updatedByName,
      version: before.version + 1,
      ...touched,
    }
    replace(invoice)
    notifyCancelled(request, invoice)
    system.audit(request, {
      action: 'invoice.cancel',
      targetType: 'invoice',
      targetId: invoice.id,
      before,
      after: invoice,
    })
    return HttpResponse.json(present(invoice))
  }),
  http.get(`${API}/company`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    return HttpResponse.json(db.company)
  }),
  http.put(`${API}/company`, async ({ request }) => {
    const denied = system.authorize(request, 'company:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as CompanyFormValues
    const before = db.company
    if (before.version != null) {
      const conflict = checkVersion(request, { version: before.version }, data)
      if (conflict) return conflict
    }
    db.company = {
      name: data.name,
      invoiceNumber: data.invoiceNumber ?? null,
      postalCode: data.postalCode ?? null,
      address: data.address ?? null,
      phone: data.phone ?? null,
      bankAccounts: data.bankAccounts.map((a) => ({
        ...a,
        accountNumber: a.accountNumber.padStart(7, '0'),
      })),
      payer: data.payer
        ? {
            ...data.payer,
            clientName: data.payer.clientName,
            accountNumber: data.payer.accountNumber.padStart(7, '0'),
          }
        : null,
      transferFee:
        data.transferFee && Number(data.transferFee) > 0 ? String(Number(data.transferFee)) : null,
      mailSubject: data.mailSubject ?? null,
      mailBody: data.mailBody ?? null,
      version: (before.version ?? -1) + 1,
      ...system.touched(request),
    }
    system.audit(request, {
      action: 'company.update',
      targetType: 'company',
      targetId: '1',
      before,
      after: db.company,
    })
    return HttpResponse.json(db.company)
  }),
]
