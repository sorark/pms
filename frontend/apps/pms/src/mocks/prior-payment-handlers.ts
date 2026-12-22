import { delay, http, HttpResponse } from 'msw'
import { checkAmountScale, checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, system } from '@/mocks/db'
import { MESSAGES } from '@/mocks/messages'
import { ensureSeeded } from '@/mocks/payroll-handlers'
import type { PriorPayment, PriorPaymentFormValues } from '@/types/prior-payment'

const API = '/api'

/** 導入前の給与支払実績（与后台 PriorPaymentService 一致） */
export type MockPriorPayment = PriorPayment & { createdAt?: string; createdByName?: string | null }

const employed = (type: string | undefined) => type === 'regular' || type === 'contract'
const yen = (sum: number) => String(Math.round(sum))

const toResponse = ({ createdAt: _c, createdByName: _n, ...p }: MockPriorPayment): PriorPayment => p

/** 支給日の重複・システムで計算した支給月との重なり・小数位 */
function validate(
  request: Request,
  employeeId: string,
  data: PriorPaymentFormValues,
  self?: string,
) {
  if (
    db.priorPayments.some(
      (p) => p.employeeId === employeeId && p.payDate === data.payDate && p.id !== self,
    )
  )
    return mockError(request, MESSAGES.priorPaymentExists, 409, 'payDate')
  ensureSeeded()
  const month = data.payDate.slice(0, 7)
  const overlap = db.payslips.some(
    (s) =>
      s.employeeId === employeeId &&
      db.payrollRuns.some((r) => r.id === s.runId && r.payDate.slice(0, 7) === month),
  )
  if (overlap) return mockError(request, MESSAGES.priorPaymentOverlap, 400, 'payDate')
  const currency = system.resolveCurrency(request, data.currency)
  if (currency instanceof Response) return currency
  for (const key of ['taxable', 'socialInsurance', 'incomeTax'] as const) {
    const scale = checkAmountScale(request, data[key], currency)
    if (scale) return scale
  }
  return currency
}

export const priorPaymentHandlers = [
  http.get(`${API}/employees/:employeeId/prior-payments`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    const employee = db.employees.find((e) => e.id === params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    const year = new URL(request.url).searchParams.get('year') ?? ''
    const list = db.priorPayments
      .filter((p) => p.employeeId === employee.id && p.payDate.startsWith(`${year}-`))
      .sort((a, b) => a.payDate.localeCompare(b.payDate))
    const total = (key: 'taxable' | 'socialInsurance' | 'incomeTax') =>
      yen(list.reduce((sum, p) => sum + Number(p[key]), 0))
    return HttpResponse.json({
      list: list.map(toResponse),
      taxable: total('taxable'),
      socialInsurance: total('socialInsurance'),
      incomeTax: total('incomeTax'),
      currency: list[0]?.currency ?? 'JPY',
    })
  }),
  http.post(`${API}/employees/:employeeId/prior-payments`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    await delay(100)
    const employee = db.employees.find((e) => e.id === params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    if (!employed(employee.type)) return mockError(request, MESSAGES.salaryNotEligible, 400)
    const data = (await request.json()) as PriorPaymentFormValues
    const currency = validate(request, employee.id, data)
    if (currency instanceof Response) return currency
    const payment: MockPriorPayment = {
      id: `pp-${db.nextId++}`,
      employeeId: employee.id,
      payDate: data.payDate,
      taxable: data.taxable,
      socialInsurance: data.socialInsurance,
      incomeTax: data.incomeTax,
      currency,
      note: data.note ?? null,
      version: 0,
      ...system.created(request),
    }
    db.priorPayments.push(payment)
    system.audit(request, {
      action: 'priorPayment.create',
      targetType: 'priorPayment',
      targetId: payment.id,
      after: payment,
    })
    return HttpResponse.json(toResponse(payment), { status: 201 })
  }),
  http.put(`${API}/employees/:employeeId/prior-payments/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    await delay(100)
    const before = db.priorPayments.find(
      (p) => p.id === params.id && p.employeeId === params.employeeId,
    )
    if (!before) return mockError(request, MESSAGES.priorPaymentNotFound, 404)
    const data = (await request.json()) as PriorPaymentFormValues
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const currency = validate(request, before.employeeId, data, before.id)
    if (currency instanceof Response) return currency
    const after: MockPriorPayment = {
      ...before,
      payDate: data.payDate,
      taxable: data.taxable,
      socialInsurance: data.socialInsurance,
      incomeTax: data.incomeTax,
      currency,
      note: data.note ?? null,
      version: before.version + 1,
      ...system.touched(request),
    }
    db.priorPayments = db.priorPayments.map((p) => (p.id === before.id ? after : p))
    system.audit(request, {
      action: 'priorPayment.update',
      targetType: 'priorPayment',
      targetId: after.id,
      before,
      after,
    })
    return HttpResponse.json(toResponse(after))
  }),
  http.delete(`${API}/employees/:employeeId/prior-payments/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    const before = db.priorPayments.find(
      (p) => p.id === params.id && p.employeeId === params.employeeId,
    )
    if (!before) return mockError(request, MESSAGES.priorPaymentNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.priorPayments = db.priorPayments.filter((p) => p.id !== before.id)
    system.audit(request, {
      action: 'priorPayment.delete',
      targetType: 'priorPayment',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
]
