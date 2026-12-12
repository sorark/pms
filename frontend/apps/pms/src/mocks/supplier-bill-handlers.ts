import { approvedHoursIn } from '@/mocks/worktime-data'
import { delay, http, HttpResponse } from 'msw'
import { checkAmountScale, checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, system } from '@/mocks/db'
import { fill } from '@/mocks/invoice-issue'
import { MESSAGES } from '@/mocks/messages'
import { withPayments } from '@/mocks/supplier-payment-data'
import {
  billablePurchaseLines,
  billOf,
  computeBill,
  generatedLines,
} from '@/mocks/supplier-bill-data'
import type { Purchase } from '@/types/purchase'
import {
  SUPPLIER_BILL_STATUSES,
  type SupplierBill,
  type SupplierBillFormValues,
  type SupplierBillReopenValues,
} from '@/types/supplier-bill'

const API = '*/api'

const field = (i: number, name: string) => `lines[${i}].${name}`
const newLineId = () => `sbl-new-${db.nextId++}`
/** 登録した人（mock の AuditFields には ID がないので別に覚える。下書きに戻したときの通知先） */
const creators = new Map<string, string>()
let billSeq = 5

const findBill = (id: unknown) => db.supplierBills.find((b) => b.id === id)
const files = (ids: string[]) =>
  ids.map((id) => system.state.files.get(id)?.info).filter((f): f is NonNullable<typeof f> => !!f)

/** 仕入を登録できる発注（発注済み・完了） */
function billableOrder(request: Request, id: string) {
  const p = db.purchases.find((x) => x.id === id)
  if (!p) return mockError(request, MESSAGES.purchaseNotFound, 400, 'purchaseOrderId')
  if (p.status !== 'ordered' && p.status !== 'completed')
    return mockError(request, MESSAGES.supplierBillOrderStatus, 400, 'purchaseOrderId')
  return p
}

/** 対象月：発注期間に重なり、同じ発注の同じ月の仕入がまだないこと */
function checkMonth(request: Request, p: Purchase, month: string) {
  if (`${month}-01` > p.endDate || `${month}-31` < p.startDate)
    return mockError(request, MESSAGES.supplierBillMonthOutside, 400, 'billingMonth')
  if (db.supplierBills.some((b) => b.purchaseOrderId === p.id && b.billingMonth === month))
    return mockError(request, fill(MESSAGES.supplierBillExists, month), 409, 'billingMonth')
  return null
}

/** 明細の検査（与后台 SupplierBillService.lines 相同） */
async function checkLines(request: Request, p: Purchase, d: SupplierBillFormValues) {
  const linked = new Set<string>()
  for (const [i, l] of d.lines.entries()) {
    if (l.purchaseLineId) {
      if (!p.lines.some((x) => x.id === l.purchaseLineId))
        return mockError(
          request,
          MESSAGES.supplierBillLineNotFound,
          400,
          field(i, 'purchaseLineId'),
        )
      if (linked.has(l.purchaseLineId))
        return mockError(
          request,
          MESSAGES.supplierBillLineDuplicated,
          400,
          field(i, 'purchaseLineId'),
        )
      linked.add(l.purchaseLineId)
    }
    const scale = checkAmountScale(request, l.unitPrice, p.currency)
    if (scale) {
      const body = (await scale.json()) as { message: string; code: string }
      return HttpResponse.json(
        { ...body, fieldErrors: { [field(i, 'unitPrice')]: body.message } },
        { status: 400 },
      )
    }
  }
  if ((d.files ?? []).some((id) => !system.state.files.has(id)))
    return mockError(request, MESSAGES.fileNotFound, 400, 'files')
  return null
}

/** 响应：支払状況は支払から計算する */
const present = (b: SupplierBill): SupplierBill => {
  const bill = withPayments(b, db.supplierPayments)
  // 承認済み作業時間：仕入明細 → 発注明細の受注明細・要員
  const purchaseLines = db.purchases.find((p) => p.id === b.purchaseOrderId)?.lines ?? []
  const approved = approvedHoursIn(db.workMonths, b.billingMonth)
  return {
    ...bill,
    lines: bill.lines.map((l) => {
      const pl = purchaseLines.find((x) => x.id === l.purchaseLineId)
      return { ...l, approvedHours: pl ? approved(pl.salesLineId, pl.employeeId) : null }
    }),
  }
}

/** 仕入の参照：事業部（purchase:view）か経理（payable:view） */
const authorizeView = (request: Request) =>
  system.authorize(request, 'purchase:view') && system.authorize(request, 'payable:view')

/** 仕入（与后台 SupplierBillController 相同的接口与检查） */
export const supplierBillHandlers = [
  http.get(`${API}/supplier-bills/candidates`, ({ request }) => {
    const denied = system.authorize(request, 'purchase:view')
    if (denied) return denied
    const month = new URL(request.url).searchParams.get('month') ?? ''
    const list = db.purchases
      .filter((p) => p.status === 'ordered' || p.status === 'completed')
      .filter((p) => billablePurchaseLines(p, month).length > 0)
      .filter(
        (p) =>
          !db.supplierBills.some((b) => b.purchaseOrderId === p.id && b.billingMonth === month),
      )
      .sort((a, b) => a.number.localeCompare(b.number))
      .map((p) => ({
        purchaseOrderId: p.id,
        number: p.number,
        title: p.title,
        partner: p.partner,
        dept: p.dept,
        owner: p.owner,
        currency: p.currency,
        amount: p.amount,
      }))
    return HttpResponse.json(list)
  }),
  http.get(`${API}/supplier-bills`, async ({ request }) => {
    const denied = authorizeView(request)
    if (denied) return denied
    await delay(200)
    const url = new URL(request.url)
    const q = (name: string) => url.searchParams.get(name) || undefined
    const page = Number(q('page') ?? 1)
    const pageSize = Number(q('pageSize') ?? 10)
    const keyword = q('keyword')?.toLowerCase()
    const status = q('status')
    if (status && !(SUPPLIER_BILL_STATUSES as readonly string[]).includes(status))
      return mockError(request, MESSAGES.badRequest, 400)
    const [month, partnerId, purchaseOrderId, deptId] = [
      'month',
      'partnerId',
      'purchaseOrderId',
      'deptId',
    ].map(q)
    const paymentStatus = q('paymentStatus')
    if (paymentStatus && !['open', 'unpaid', 'partial', 'paid'].includes(paymentStatus))
      return mockError(request, MESSAGES.badRequest, 400)
    const dueTo = q('dueTo')
    let list = db.supplierBills.map(present).filter((b) => {
      const partner = db.partners.find((p) => p.id === b.partnerId)
      const order = db.purchases.find((p) => p.id === b.purchaseOrderId)
      return (
        (!keyword ||
          [
            b.number,
            b.supplierInvoiceNo,
            order?.number,
            order?.title,
            partner?.code,
            partner?.name,
            partner?.nameKana,
            partner?.shortName,
          ]
            .filter((v): v is string => !!v)
            .some((v) => v.toLowerCase().includes(keyword))) &&
        (!month || b.billingMonth === month) &&
        (!partnerId || b.partnerId === partnerId) &&
        (!purchaseOrderId || b.purchaseOrderId === purchaseOrderId) &&
        (!deptId || order?.deptId === deptId) &&
        (!status || b.status === status) &&
        (!paymentStatus ||
          (paymentStatus === 'open'
            ? b.paymentStatus === 'unpaid' || b.paymentStatus === 'partial'
            : b.paymentStatus === paymentStatus)) &&
        (!dueTo || b.dueDate <= dueTo)
      )
    })
    const [key, dir] = (q('sort') ?? 'billingMonth.desc').split('.') as [keyof SupplierBill, string]
    const value = (b: SupplierBill) => (key === 'total' ? Number(b.total) : String(b[key] ?? ''))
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
  http.get(`${API}/supplier-bills/:id`, ({ params, request }) => {
    const denied = authorizeView(request)
    if (denied) return denied
    const bill = findBill(params.id)
    return bill
      ? HttpResponse.json(present(bill))
      : mockError(request, MESSAGES.supplierBillNotFound, 404)
  }),
  http.post(`${API}/supplier-bills/generate`, async ({ request }) => {
    const denied = system.authorize(request, 'purchase:edit')
    if (denied) return denied
    const body = (await request.json()) as { purchaseOrderId: string; month: string }
    const p = billableOrder(request, body.purchaseOrderId)
    if (p instanceof Response) return p
    const monthError = checkMonth(request, p, body.month)
    if (monthError) return monthError
    const lines = generatedLines(p, body.month, approvedHoursIn(db.workMonths, body.month))
    if (lines.length === 0) return mockError(request, MESSAGES.supplierBillNoLines, 400, 'month')
    const [y, m] = body.month.split('-').map(Number)
    const billDate = `${body.month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
    const partner = db.partners.find((x) => x.id === p.partnerId)
    const bill: SupplierBill = {
      ...billOf(
        billSeq++,
        p,
        partner,
        body.month,
        { lines, taxRounding: 'down', billDate },
        newLineId,
      ),
      id: `sb-new-${db.nextId++}`,
      files: [],
      version: 0,
      ...system.created(request),
    }
    db.supplierBills.push(bill)
    const user = system.currentUser(request)
    if (user) creators.set(bill.id, user.id)
    system.audit(request, {
      action: 'supplierBill.create',
      targetType: 'supplierBill',
      targetId: bill.id,
      after: bill,
    })
    return HttpResponse.json(present(bill), { status: 201 })
  }),
  http.put(`${API}/supplier-bills/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'purchase:edit')
    if (denied) return denied
    const before = findBill(params.id)
    if (!before) return mockError(request, MESSAGES.supplierBillNotFound, 404)
    const data = (await request.json()) as SupplierBillFormValues
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    if (before.status !== 'draft') return mockError(request, MESSAGES.supplierBillNotDraft, 409)
    if (data.purchaseOrderId !== before.purchaseOrderId)
      return mockError(request, MESSAGES.supplierBillFixed, 400, 'purchaseOrderId')
    if (data.billingMonth !== before.billingMonth)
      return mockError(request, MESSAGES.supplierBillFixed, 400, 'billingMonth')
    const p = db.purchases.find((x) => x.id === before.purchaseOrderId)
    if (!p) return mockError(request, MESSAGES.purchaseNotFound, 400)
    const error = await checkLines(request, p, data)
    if (error) return error
    const partner = db.partners.find((x) => x.id === p.partnerId)
    const computed = computeBill(p, data, newLineId, before)
    const bill: SupplierBill = {
      ...before,
      ...computed,
      billDate: data.billDate,
      supplierInvoiceNo: data.supplierInvoiceNo ?? null,
      dueDate:
        data.dueDate ?? billOf(0, p, partner, before.billingMonth, { ...data }, newLineId).dueDate,
      files: files(data.files ?? []),
      note: data.note ?? null,
      version: before.version + 1,
      ...system.touched(request),
    }
    db.supplierBills = db.supplierBills.map((b) => (b.id === before.id ? bill : b))
    system.audit(request, {
      action: 'supplierBill.update',
      targetType: 'supplierBill',
      targetId: bill.id,
      before,
      after: bill,
    })
    return HttpResponse.json(present(bill))
  }),
  http.delete(`${API}/supplier-bills/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'purchase:edit')
    if (denied) return denied
    const before = findBill(params.id)
    if (!before) return mockError(request, MESSAGES.supplierBillNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    if (before.status !== 'draft') return mockError(request, MESSAGES.supplierBillNotDraft, 409)
    db.supplierBills = db.supplierBills.filter((b) => b.id !== before.id)
    system.audit(request, {
      action: 'supplierBill.delete',
      targetType: 'supplierBill',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
  http.post(`${API}/supplier-bills/:id/confirm`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payable:edit')
    if (denied) return denied
    const before = findBill(params.id)
    if (!before) return mockError(request, MESSAGES.supplierBillNotFound, 404)
    const conflict = checkVersion(request, before, (await request.json()) as { version: number })
    if (conflict) return conflict
    if (before.status !== 'draft') return mockError(request, MESSAGES.supplierBillNotDraft, 409)
    for (const [i, l] of before.lines.entries()) {
      if (Number(l.quantity) === 0)
        return mockError(request, fill(MESSAGES.supplierBillQuantityZero, i + 1), 400)
      if (l.lowerHours != null && l.workHours == null)
        return mockError(request, fill(MESSAGES.supplierBillHoursRequired, i + 1), 400)
    }
    const touched = system.touched(request)
    const bill: SupplierBill = {
      ...before,
      status: 'confirmed',
      confirmedAt: touched.updatedAt,
      confirmedByName: touched.updatedByName,
      version: before.version + 1,
      ...touched,
    }
    db.supplierBills = db.supplierBills.map((b) => (b.id === before.id ? bill : b))
    system.audit(request, {
      action: 'supplierBill.confirm',
      targetType: 'supplierBill',
      targetId: bill.id,
      before,
      after: bill,
    })
    return HttpResponse.json(present(bill))
  }),
  http.post(`${API}/supplier-bills/:id/reopen`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payable:edit')
    if (denied) return denied
    const before = findBill(params.id)
    if (!before) return mockError(request, MESSAGES.supplierBillNotFound, 404)
    const body = (await request.json()) as SupplierBillReopenValues
    const conflict = checkVersion(request, before, body)
    if (conflict) return conflict
    if (before.status !== 'confirmed')
      return mockError(request, MESSAGES.supplierBillNotConfirmed, 409)
    if (present(before).paidAmount !== '0')
      return mockError(request, MESSAGES.supplierBillPaid, 409)
    const bill: SupplierBill = {
      ...before,
      status: 'draft',
      confirmedAt: null,
      confirmedByName: null,
      version: before.version + 1,
      ...system.touched(request),
    }
    db.supplierBills = db.supplierBills.map((b) => (b.id === before.id ? bill : b))
    system.audit(request, {
      action: 'supplierBill.reopen',
      targetType: 'supplierBill',
      targetId: bill.id,
      before,
      after: bill,
    })
    const creator = creators.get(bill.id)
    const reason = body.reason.trim()
    if (creator && creator !== system.currentUser(request)?.id)
      system.notify(request, [creator], {
        type: 'supplierBill.reopened',
        title: {
          'zh-CN': `仕入 ${bill.number}（${bill.billingMonth}）已退回下書き：${reason}`,
          ja: `仕入 ${bill.number}（${bill.billingMonth}）が下書きに戻されました：${reason}`,
          en: `Supplier bill ${bill.number} (${bill.billingMonth}) was returned to draft: ${reason}`,
        },
        link: `/supplier-bills/${bill.id}`,
      })
    return HttpResponse.json(present(bill))
  }),
]
