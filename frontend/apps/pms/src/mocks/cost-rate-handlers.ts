import { costLines } from './expense-data'
import { delay, http, HttpResponse } from 'msw'
import { checkAmountScale, checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { shiftMonth } from '@/components/invoice/form-values'
import { db, system } from '@/mocks/db'
import type { MockCostRate, MockProjectBudget } from '@/mocks/cost-rate-data'
import { MESSAGES } from '@/mocks/messages'
import type { CostRate, CostRateFormValues } from '@/types/cost-rate'
import type { ProjectBudget, ProjectBudgetFormValues } from '@/types/project'

const API = '*/api'
const employed = (type: string | undefined) => type === 'regular' || type === 'contract'

/** 社員の単価履歴（新しい順）。適用終了月 = 次の単価の前月 */
function ratesOf(employeeId: string): CostRate[] {
  const list = db.costRates
    .filter((r) => r.employeeId === employeeId)
    .sort((a, b) => b.startMonth.localeCompare(a.startMonth))
  return list.map((r, i) => ({
    ...r,
    endMonth: i === 0 ? null : shiftMonth(list[i - 1].startMonth, -1),
  }))
}

/** その月に適用される単価 */
function rateAt(employeeId: string, month: string) {
  return ratesOf(employeeId).find((r) => r.startMonth <= month)
}

const yen = (n: number) => String(Math.round(n))
const hours = (n: number) => n.toFixed(2)
/** 消化率（与后台 ProjectBudgetService.rate 相同：小数 1 位で四捨五入、予算なし・0 は null） */
const rate = (actual: number, budget: string | null) =>
  budget == null || Number(budget) === 0
    ? null
    : (Math.round((actual * 1000) / Number(budget)) / 10).toFixed(1)

interface Acc {
  sales: number
  purchase: number
  expense: number
  labor: number
  hours: number
}

/** 予算と実績（与后台 ProjectBudgetService.of 相同。mock の通貨は JPY だけ） */
export function budgetOf(projectId: string, version: number): ProjectBudget {
  const budget: MockProjectBudget = db.projectBudgets[projectId] ?? {
    sales: null,
    cost: null,
    hours: null,
    currency: null,
  }
  const orderIds = new Set(db.orders.filter((o) => o.projectId === projectId).map((o) => o.id))
  const lineIds = new Set(
    db.orders.filter((o) => orderIds.has(o.id)).flatMap((o) => o.lines.map((l) => l.id)),
  )
  const months = new Map<string, Acc>()
  const acc = (m: string) => {
    const a = months.get(m) ?? { sales: 0, purchase: 0, expense: 0, labor: 0, hours: 0 }
    months.set(m, a)
    return a
  }
  for (const i of db.invoices)
    if (i.status === 'issued' && i.orderId && orderIds.has(i.orderId))
      acc(i.billingMonth).sales += Number(i.subtotal)
  for (const b of db.supplierBills) {
    const po = db.purchases.find((p) => p.id === b.purchaseOrderId)
    if (b.status === 'confirmed' && po?.salesOrderId && orderIds.has(po.salesOrderId))
      acc(b.billingMonth).purchase += Number(b.subtotal)
  }
  for (const c of db.expenses)
    if (c.stage === 'confirmed' || c.stage === 'paid')
      for (const l of costLines(c))
        if (l.projectId === projectId) acc(l.date.slice(0, 7)).expense += Number(l.amount)
  let unrated = 0
  for (const m of db.workMonths) {
    if (!m.approved) continue
    const h = m.entries
      .filter((e) => e.projectId === projectId || (e.orderLineId && lineIds.has(e.orderLineId)))
      .reduce((s, e) => s + Number(e.hours), 0)
    if (h === 0) continue
    const a = acc(m.month)
    a.hours += h
    if (!employed(db.employees.find((e) => e.id === m.employeeId)?.type)) continue
    const r = rateAt(m.employeeId, m.month)
    if (r) a.labor += h * Number(r.hourlyRate)
    else unrated += h
  }
  const toActual = (a: Acc) => {
    const labor = Math.round(a.labor)
    const cost = a.purchase + a.expense + labor
    return {
      sales: yen(a.sales),
      purchaseCost: yen(a.purchase),
      expenseCost: yen(a.expense),
      laborCost: yen(labor),
      cost: yen(cost),
      profit: yen(a.sales - cost),
      hours: hours(a.hours),
    }
  }
  const sorted = [...months.entries()].sort(([a], [b]) => a.localeCompare(b))
  const total: Acc = { sales: 0, purchase: 0, expense: 0, labor: 0, hours: 0 }
  for (const [, a] of sorted) {
    total.sales += a.sales
    total.purchase += a.purchase
    total.expense += a.expense
    total.labor += Math.round(a.labor)
    total.hours += a.hours
  }
  const actual = toActual(total)
  return {
    version,
    currency: budget.currency ?? 'JPY',
    budgetSales: budget.sales,
    budgetCost: budget.cost,
    budgetProfit:
      budget.sales != null && budget.cost != null
        ? yen(Number(budget.sales) - Number(budget.cost))
        : null,
    budgetHours: budget.hours,
    actual,
    salesRate: rate(Number(actual.sales), budget.sales),
    costRate: rate(Number(actual.cost), budget.cost),
    hoursRate: rate(Number(actual.hours), budget.hours),
    unratedHours: hours(unrated),
    months: sorted.map(([month, a]) => ({ month, actual: toActual(a) })),
  }
}

export const costRateHandlers = [
  http.get(`${API}/employees/:employeeId/cost-rates`, ({ params, request }) => {
    const denied = system.authorize(request, 'employee:cost')
    if (denied) return denied
    const employee = db.employees.find((e) => e.id === params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    return HttpResponse.json(ratesOf(employee.id))
  }),
  http.post(`${API}/employees/:employeeId/cost-rates`, async ({ params, request }) => {
    const denied = system.authorize(request, 'employee:cost')
    if (denied) return denied
    await delay(100)
    const employee = db.employees.find((e) => e.id === params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    if (!employed(employee.type)) return mockError(request, MESSAGES.costRateNotEligible, 400)
    const data = (await request.json()) as CostRateFormValues
    if (db.costRates.some((r) => r.employeeId === employee.id && r.startMonth === data.startMonth))
      return mockError(request, MESSAGES.costRateExists, 409, 'startMonth')
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const scale = checkAmountScale(request, data.hourlyRate, currency)
    if (scale) return scale
    const rate: MockCostRate = {
      id: `cr-new-${db.nextId++}`,
      employeeId: employee.id,
      startMonth: data.startMonth,
      hourlyRate: data.hourlyRate,
      currency,
      note: data.note ?? null,
      version: 0,
      ...system.created(request),
    }
    db.costRates.push(rate)
    system.audit(request, {
      action: 'costRate.create',
      targetType: 'costRate',
      targetId: rate.id,
      after: rate,
    })
    return HttpResponse.json(
      ratesOf(employee.id).find((r) => r.id === rate.id),
      { status: 201 },
    )
  }),
  http.put(`${API}/employees/:employeeId/cost-rates/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'employee:cost')
    if (denied) return denied
    await delay(100)
    const before = db.costRates.find(
      (r) => r.id === params.id && r.employeeId === params.employeeId,
    )
    if (!before) return mockError(request, MESSAGES.costRateNotFound, 404)
    const data = (await request.json()) as CostRateFormValues
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    if (
      db.costRates.some(
        (r) =>
          r.employeeId === before.employeeId &&
          r.startMonth === data.startMonth &&
          r.id !== before.id,
      )
    )
      return mockError(request, MESSAGES.costRateExists, 409, 'startMonth')
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const scale = checkAmountScale(request, data.hourlyRate, currency)
    if (scale) return scale
    const after: MockCostRate = {
      ...before,
      startMonth: data.startMonth,
      hourlyRate: data.hourlyRate,
      currency,
      note: data.note ?? null,
      version: before.version + 1,
      ...system.touched(request),
    }
    db.costRates = db.costRates.map((r) => (r.id === before.id ? after : r))
    system.audit(request, {
      action: 'costRate.update',
      targetType: 'costRate',
      targetId: after.id,
      before,
      after,
    })
    return HttpResponse.json(ratesOf(after.employeeId).find((r) => r.id === after.id))
  }),
  http.delete(`${API}/employees/:employeeId/cost-rates/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'employee:cost')
    if (denied) return denied
    const before = db.costRates.find(
      (r) => r.id === params.id && r.employeeId === params.employeeId,
    )
    if (!before) return mockError(request, MESSAGES.costRateNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.costRates = db.costRates.filter((r) => r.id !== before.id)
    system.audit(request, {
      action: 'costRate.delete',
      targetType: 'costRate',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),

  // プロジェクトの予算と実績（project:view かつ profit:view、更新は project:edit かつ profit:view）
  http.get(`${API}/projects/:id/budget`, ({ params, request }) => {
    const denied =
      system.authorize(request, 'project:view') ?? system.authorize(request, 'profit:view')
    if (denied) return denied
    const project = db.projects.find((p) => p.id === params.id)
    if (!project) return mockError(request, MESSAGES.projectNotFound, 404)
    return HttpResponse.json(budgetOf(project.id, project.version))
  }),
  http.put(`${API}/projects/:id/budget`, async ({ params, request }) => {
    const denied =
      system.authorize(request, 'project:edit') ?? system.authorize(request, 'profit:view')
    if (denied) return denied
    await delay(100)
    const before = db.projects.find((p) => p.id === params.id)
    if (!before) return mockError(request, MESSAGES.projectNotFound, 404)
    const data = (await request.json()) as ProjectBudgetFormValues
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const scale =
      checkAmountScale(request, data.sales, currency) ??
      checkAmountScale(request, data.cost, currency)
    if (scale) return scale
    const prev = db.projectBudgets[before.id]
    db.projectBudgets[before.id] = {
      sales: data.sales ?? null,
      cost: data.cost ?? null,
      hours: data.hours == null ? null : Number(data.hours).toFixed(2),
      currency: data.sales == null && data.cost == null ? null : currency,
    }
    const after = { ...before, version: before.version + 1, ...system.touched(request) }
    db.projects = db.projects.map((p) => (p.id === before.id ? after : p))
    system.audit(request, {
      action: 'project.budget',
      targetType: 'project',
      targetId: before.id,
      before: { budgetSales: prev?.sales ?? null, budgetCost: prev?.cost ?? null },
      after: { budgetSales: data.sales ?? null, budgetCost: data.cost ?? null },
    })
    return HttpResponse.json(budgetOf(after.id, after.version))
  }),
]
