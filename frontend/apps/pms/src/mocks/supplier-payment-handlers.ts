import { delay, http, HttpResponse } from 'msw'
import { checkAmountScale, checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, system } from '@/mocks/db'
import { tokyoToday } from '@/mocks/invoice-data'
import { fill } from '@/mocks/invoice-issue'
import { MESSAGES } from '@/mocks/messages'
import { billPaid, withPayments } from '@/mocks/supplier-payment-data'
import type { PayableRow, PayableSummary } from '@/types/payable'
import type { SupplierBill } from '@/types/supplier-bill'
import type { OpenBill, SupplierPayment, SupplierPaymentFormValues } from '@/types/supplier-payment'

const API = '*/api'

const field = (i: number, name: string) => `allocations[${i}].${name}`
const findPayment = (id: unknown) => db.supplierPayments.find((p) => p.id === id)
const bill = (id: string) => db.supplierBills.find((b) => b.id === id)

/** この支払の消込で仕入ごとに支払済みになった額 */
const settledBy = (p?: SupplierPayment) =>
  new Map((p?.allocations ?? []).map((a) => [a.billId, Number(a.amount) + Number(a.fee)] as const))

/** 响应：消込先の仕入の表示と残高（この支払の消込を戻した額）、支払額・手数料、仕入先の負担区分 */
function present(p: SupplierPayment): SupplierPayment {
  const partner = db.partners.find((x) => x.id === p.partnerId)
  const allocations = p.allocations.map((a) => {
    const b = bill(a.billId)
    return {
      ...a,
      billNumber: b?.number ?? null,
      purchaseOrder: b?.purchaseOrder ?? null,
      billingMonth: b?.billingMonth ?? '',
      dueDate: b?.dueDate ?? null,
      billTotal: b?.total ?? '0',
      balance: b
        ? String(
            Number(b.total) -
              billPaid(b.id, db.supplierPayments) +
              Number(a.amount) +
              Number(a.fee),
          )
        : '0',
    }
  })
  return {
    ...p,
    partner: partner ? { code: partner.code, name: partner.name } : p.partner,
    transferFeeBearer: partner?.transferFeeBearer ?? null,
    allocations,
    amount: String(p.allocations.reduce((s, a) => s + Number(a.amount), 0)),
    fee: String(p.allocations.reduce((s, a) => s + Number(a.fee), 0)),
  }
}

async function scaleError(request: Request, amount: string | null | undefined, name: string) {
  const res = checkAmountScale(request, amount, 'JPY')
  if (!res) return null
  const body = (await res.json()) as { message: string }
  return HttpResponse.json({ ...body, fieldErrors: { [name]: body.message } }, { status: 400 })
}

/** 业务规则检查（与后台 SupplierPaymentService.build 相同）。current 为空表示新建 */
async function validate(request: Request, d: SupplierPaymentFormValues, current?: SupplierPayment) {
  if (!current || current.partnerId !== d.partnerId) {
    const partner = db.partners.find((p) => p.id === d.partnerId)
    if (!partner) return mockError(request, MESSAGES.partnerNotFound, 400, 'partnerId')
    if (!partner.supplier) return mockError(request, MESSAGES.partnerNotSupplier, 400, 'partnerId')
  }
  const own = settledBy(current)
  const seen = new Set<string>()
  let total = 0
  for (const [i, a] of d.allocations.entries()) {
    const fee = a.fee ?? '0'
    const b = bill(a.billId)
    if (!b || b.partnerId !== d.partnerId || b.status !== 'confirmed')
      return mockError(request, MESSAGES.supplierPaymentBillNotOpen, 400, field(i, 'billId'))
    if (seen.has(a.billId))
      return mockError(request, MESSAGES.supplierPaymentBillDuplicated, 400, field(i, 'billId'))
    seen.add(a.billId)
    for (const [value, name] of [
      [a.amount, 'amount'],
      [fee, 'fee'],
    ] as const) {
      const error = await scaleError(request, value, field(i, name))
      if (error) return error
    }
    const settled = Number(a.amount) + Number(fee)
    if (settled <= 0)
      return mockError(request, MESSAGES.paymentAllocationZero, 400, field(i, 'amount'))
    const balance = Number(b.total) - billPaid(b.id, db.supplierPayments) + (own.get(b.id) ?? 0)
    if (settled > balance)
      return mockError(
        request,
        fill(MESSAGES.supplierPaymentOverBalance, String(balance)),
        400,
        field(i, 'amount'),
      )
    total += Number(a.amount)
  }
  if (total <= 0) return mockError(request, MESSAGES.supplierPaymentZero, 400, 'allocations')
  return null
}

function toPayment(d: SupplierPaymentFormValues) {
  return {
    partnerId: d.partnerId,
    partner: null,
    transferFeeBearer: null,
    paymentDate: d.paymentDate,
    amount: '0',
    fee: '0',
    currency: 'JPY',
    method: d.method,
    note: d.note ?? null,
    allocations: d.allocations.map((a) => ({
      billId: a.billId,
      billNumber: null,
      purchaseOrder: null,
      billingMonth: '',
      dueDate: null,
      billTotal: '0',
      balance: '0',
      amount: String(Number(a.amount)),
      fee: String(Number(a.fee ?? '0')),
    })),
  }
}

/** 全銀データ（mock：后台と同じレコード構成。名義はカナのまま、文字コードは UTF-8） */
function zenginText(list: SupplierPayment[]) {
  const pad = (v: string, n: number) => (v + ' '.repeat(n)).slice(0, n)
  const num = (v: string | number, n: number) => String(v).padStart(n, '0')
  const type = { ordinary: '1', checking: '2', savings: '4' } as const
  const payer = db.company.payer!
  const date = list[0].paymentDate
  const rows = [
    pad(
      `1210${payer.clientCode}${pad(payer.clientName, 40)}${date.slice(5, 7)}${date.slice(8)}` +
        `${payer.bankCode}${pad('', 15)}${payer.branchCode}${pad('', 15)}` +
        `${type[payer.accountType]}${payer.accountNumber}`,
      120,
    ),
  ]
  let total = 0
  for (const p of list) {
    const a = db.partnerBankAccounts.find((x) => x.partnerId === p.partnerId)!
    total += Number(p.amount)
    rows.push(
      pad(
        `2${a.bankCode}${pad('', 15)}${a.branchCode}${pad('', 15)}    ${type[a.accountType]}` +
          `${a.accountNumber}${pad(a.accountHolder, 30)}${num(p.amount, 10)}0`,
        120,
      ),
    )
  }
  rows.push(pad(`8${num(list.length, 6)}${num(total, 12)}`, 120), pad('9', 120))
  return rows.join('\r\n') + '\r\n'
}

/** 支払・買掛金・全銀データ（与后台 SupplierPaymentController / PayableController 相同的接口与检查） */
export const supplierPaymentHandlers = [
  http.get(`${API}/payables`, ({ request }) => {
    const denied = system.authorize(request, 'payable:view')
    if (denied) return denied
    const today = tokyoToday()
    const groups = new Map<string, PayableRow>()
    for (const b of db.supplierBills.map((x) => withPayments(x, db.supplierPayments))) {
      if (b.status !== 'confirmed' || Number(b.balance) <= 0) continue
      const partner = db.partners.find((p) => p.id === b.partnerId)
      const key = `${b.partnerId}/${b.currency}`
      const row = groups.get(key) ?? {
        partnerId: b.partnerId,
        partnerCode: partner?.code ?? '',
        partnerName: partner?.name ?? '',
        transferFeeBearer: partner?.transferFeeBearer ?? 'ours',
        currency: b.currency,
        billCount: 0,
        balance: '0',
        overdue: '0',
        nextDueDate: b.dueDate,
      }
      groups.set(key, {
        ...row,
        billCount: row.billCount + 1,
        balance: String(Number(row.balance) + Number(b.balance)),
        overdue: String(Number(row.overdue) + (b.dueDate < today ? Number(b.balance) : 0)),
        nextDueDate: b.dueDate < row.nextDueDate ? b.dueDate : row.nextDueDate,
      })
    }
    const rows = [...groups.values()].sort((a, b) => Number(b.balance) - Number(a.balance))
    const totals = new Map<string, PayableSummary['totals'][number]>()
    for (const r of rows) {
      const t = totals.get(r.currency) ?? {
        currency: r.currency,
        billCount: 0,
        balance: '0',
        overdue: '0',
      }
      totals.set(r.currency, {
        ...t,
        billCount: t.billCount + r.billCount,
        balance: String(Number(t.balance) + Number(r.balance)),
        overdue: String(Number(t.overdue) + Number(r.overdue)),
      })
    }
    const summary: PayableSummary = { asOf: today, rows, totals: [...totals.values()] }
    return HttpResponse.json(summary)
  }),
  http.get(`${API}/supplier-payments/open-bills`, ({ request }) => {
    const denied = system.authorize(request, 'payable:edit')
    if (denied) return denied
    const url = new URL(request.url)
    const partnerId = url.searchParams.get('partnerId')
    const own = settledBy(findPayment(url.searchParams.get('paymentId')))
    const today = tokyoToday()
    const result: OpenBill[] = db.supplierBills
      .filter((b) => b.partnerId === partnerId && b.status === 'confirmed')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.number.localeCompare(b.number))
      .flatMap((b: SupplierBill) => {
        const paid = billPaid(b.id, db.supplierPayments) - (own.get(b.id) ?? 0)
        const balance = Number(b.total) - paid
        if (balance <= 0 && !own.has(b.id)) return []
        return [
          {
            id: b.id,
            number: b.number,
            purchaseOrder: b.purchaseOrder,
            billingMonth: b.billingMonth,
            supplierInvoiceNo: b.supplierInvoiceNo,
            dueDate: b.dueDate,
            currency: b.currency,
            total: b.total,
            balance: String(balance),
            paymentStatus:
              paid >= Number(b.total) ? 'paid' : paid > 0 ? ('partial' as const) : 'unpaid',
            overdue: balance > 0 && b.dueDate < today,
          },
        ]
      })
    return HttpResponse.json(result)
  }),
  http.get(`${API}/supplier-payments/zengin`, ({ request }) => {
    const denied =
      system.authorize(request, 'payable:edit') ?? system.authorize(request, 'partner:bank')
    if (denied) return denied
    const ids = new URL(request.url).searchParams.getAll('ids')
    if (ids.length === 0) return mockError(request, MESSAGES.zenginEmpty, 400)
    const list = ids.map(findPayment)
    if (list.some((p) => !p)) return mockError(request, MESSAGES.supplierPaymentNotFound, 404)
    const payments = (list as SupplierPayment[]).map(present)
    if (!db.company.payer) return mockError(request, MESSAGES.zenginPayerMissing, 400)
    if (payments.some((p) => p.method !== 'transfer'))
      return mockError(request, MESSAGES.zenginNotTransfer, 400)
    if (new Set(payments.map((p) => p.paymentDate)).size > 1)
      return mockError(request, MESSAGES.zenginDateMixed, 400)
    const missing = payments.find(
      (p) => !db.partnerBankAccounts.some((a) => a.partnerId === p.partnerId),
    )
    if (missing)
      return mockError(
        request,
        fill(MESSAGES.zenginAccountMissing, missing.partner?.name ?? ''),
        400,
      )
    const name = `zengin-${payments[0].paymentDate.replaceAll('-', '')}.txt`
    return new HttpResponse(zenginText(payments), {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="${name}"`,
      },
    })
  }),
  http.post(`${API}/supplier-payments/batch`, async ({ request }) => {
    const denied = system.authorize(request, 'payable:edit')
    if (denied) return denied
    await delay(200)
    const body = (await request.json()) as { paymentDate: string; billIds: string[] }
    const groups = new Map<string, SupplierBill[]>()
    for (const id of body.billIds) {
      const b = bill(id)
      if (!b) return mockError(request, MESSAGES.supplierBillNotFound, 404)
      const balance = Number(b.total) - billPaid(b.id, db.supplierPayments)
      if (b.status !== 'confirmed' || balance <= 0)
        return mockError(
          request,
          fill(MESSAGES.supplierPaymentBillClosed, b.number),
          400,
          'billIds',
        )
      groups.set(b.partnerId, [...(groups.get(b.partnerId) ?? []), b])
    }
    const defaultFee = Number(db.company.transferFee ?? 0)
    const created: SupplierPayment[] = []
    for (const [partnerId, bills] of groups) {
      const partner = db.partners.find((p) => p.id === partnerId)
      const balanceOf = (b: SupplierBill) => Number(b.total) - billPaid(b.id, db.supplierPayments)
      // 先方負担：残高の最も大きい仕入から手数料を一回だけ差し引く
      const feeBill =
        partner?.transferFeeBearer === 'theirs' && defaultFee > 0
          ? [...bills]
              .sort((a, b) => balanceOf(b) - balanceOf(a))
              .find((b) => balanceOf(b) > defaultFee)
          : undefined
      const payment: SupplierPayment = present({
        ...toPayment({
          partnerId,
          paymentDate: body.paymentDate,
          method: 'transfer',
          allocations: bills.map((b) => {
            const fee = b === feeBill ? defaultFee : 0
            return { billId: b.id, amount: String(balanceOf(b) - fee), fee: String(fee) }
          }),
        }),
        id: `sp-${db.nextId++}`,
        version: 0,
        ...system.created(request),
      })
      db.supplierPayments.push(payment)
      created.push(payment)
      system.audit(request, {
        action: 'supplierPayment.batch',
        targetType: 'supplierPayment',
        targetId: payment.id,
        after: payment,
      })
    }
    return HttpResponse.json(created.map(present), { status: 201 })
  }),
  http.get(`${API}/supplier-payments`, async ({ request }) => {
    const denied = system.authorize(request, 'payable:view')
    if (denied) return denied
    await delay(200)
    const url = new URL(request.url)
    const q = (name: string) => url.searchParams.get(name) || undefined
    const page = Number(q('page') ?? 1)
    const pageSize = Number(q('pageSize') ?? 10)
    const keyword = q('keyword')?.toLowerCase()
    const [partnerId, from, to, method] = ['partnerId', 'from', 'to', 'method'].map(q)
    let list = db.supplierPayments.map(present).filter((p) => {
      const partner = db.partners.find((x) => x.id === p.partnerId)
      return (
        (!keyword ||
          [partner?.code, partner?.name, partner?.nameKana, partner?.shortName, p.note]
            .filter((v): v is string => !!v)
            .some((v) => v.toLowerCase().includes(keyword))) &&
        (!partnerId || p.partnerId === partnerId) &&
        (!from || p.paymentDate >= from) &&
        (!to || p.paymentDate <= to) &&
        (!method || p.method === method)
      )
    })
    const [key, dir] = (q('sort') ?? 'paymentDate.desc').split('.') as [
      keyof SupplierPayment,
      string,
    ]
    const value = (p: SupplierPayment) =>
      key === 'amount' ? Number(p.amount) : String(p[key] ?? '')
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
  http.get(`${API}/supplier-payments/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'payable:view')
    if (denied) return denied
    const payment = findPayment(params.id)
    return payment
      ? HttpResponse.json(present(payment))
      : mockError(request, MESSAGES.supplierPaymentNotFound, 404)
  }),
  http.post(`${API}/supplier-payments`, async ({ request }) => {
    const denied = system.authorize(request, 'payable:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as SupplierPaymentFormValues
    if (!data.allocations?.length)
      return mockError(request, MESSAGES.paymentAllocationZero, 400, 'allocations')
    const invalid = await validate(request, data)
    if (invalid) return invalid
    const payment: SupplierPayment = {
      ...toPayment(data),
      id: `sp-${db.nextId++}`,
      version: 0,
      ...system.created(request),
    }
    db.supplierPayments.push(payment)
    const result = present(payment)
    system.audit(request, {
      action: 'supplierPayment.create',
      targetType: 'supplierPayment',
      targetId: payment.id,
      after: result,
    })
    return HttpResponse.json(result, { status: 201 })
  }),
  http.put(`${API}/supplier-payments/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payable:edit')
    if (denied) return denied
    await delay(200)
    const before = findPayment(params.id)
    if (!before) return mockError(request, MESSAGES.supplierPaymentNotFound, 404)
    const data = (await request.json()) as SupplierPaymentFormValues
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const invalid = await validate(request, data, before)
    if (invalid) return invalid
    const payment: SupplierPayment = {
      ...before,
      ...toPayment(data),
      version: before.version + 1,
      ...system.touched(request),
    }
    db.supplierPayments = db.supplierPayments.map((p) => (p.id === before.id ? payment : p))
    const result = present(payment)
    system.audit(request, {
      action: 'supplierPayment.update',
      targetType: 'supplierPayment',
      targetId: payment.id,
      before,
      after: result,
    })
    return HttpResponse.json(result)
  }),
  http.delete(`${API}/supplier-payments/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'payable:edit')
    if (denied) return denied
    const before = findPayment(params.id)
    if (!before) return mockError(request, MESSAGES.supplierPaymentNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.supplierPayments = db.supplierPayments.filter((p) => p.id !== before.id)
    system.audit(request, {
      action: 'supplierPayment.delete',
      targetType: 'supplierPayment',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
]
