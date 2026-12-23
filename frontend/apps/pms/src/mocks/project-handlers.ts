import { costLines } from './expense-data'
import { delay, http, HttpResponse } from 'msw'
import { checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, ownerTexts, system } from '@/mocks/db'
import { nextInYear } from '@/mocks/numbering'
import { MESSAGES } from '@/mocks/messages'
import { projectNumber } from '@/mocks/project-data'
import {
  PROJECT_STATUSES,
  PROJECT_TYPES,
  type Project,
  type ProjectFormValues,
} from '@/types/project'

const API = '*/api'

const findProject = (id: unknown) => db.projects.find((p) => p.id === id)
const can = (request: Request, permission: string) => system.authorize(request, permission) === null

/** 時間の合計（小数 2 桁の文字列。浮動小数の誤差を避けて分で足す） */
const sumHours = (hours: string[]) =>
  (hours.reduce((s, h) => s + Math.round(Number(h) * 60), 0) / 60).toFixed(2)

/** プロジェクトの実績（与后台 ProjectActualsService 一致）。権限のない部分は null */
function actualsOf(request: Request, project: Project) {
  const lineIds = new Set(
    db.orders.filter((o) => o.projectId === project.id).flatMap((o) => o.lines.map((l) => l.id)),
  )
  let work = null
  if (can(request, 'worktime:view') || can(request, 'worktime:approve')) {
    const groups = new Map<string, { row: Record<string, unknown>; hours: string[] }>()
    for (const m of db.workMonths)
      for (const e of m.entries) {
        if (e.projectId !== project.id && !(e.orderLineId && lineIds.has(e.orderLineId))) continue
        const key = `${m.month}|${m.employeeId}|${e.category}|${m.approved}`
        const emp = db.employees.find((x) => x.id === m.employeeId)
        const g = groups.get(key) ?? {
          row: {
            month: m.month,
            employeeId: m.employeeId,
            employeeCode: emp?.code ?? '',
            employeeName: emp?.name ?? '',
            category: e.category,
            approved: m.approved,
          },
          hours: [],
        }
        g.hours.push(e.hours)
        groups.set(key, g)
      }
    work = [...groups.values()]
      .map(
        (g) =>
          ({ ...g.row, hours: sumHours(g.hours) }) as {
            month: string
            employeeId: string
            employeeCode: string
            employeeName: string
            category: string
            approved: boolean
            hours: string
          },
      )
      .sort(
        (a, b) =>
          b.month.localeCompare(a.month) ||
          a.employeeCode.localeCompare(b.employeeCode) ||
          a.category.localeCompare(b.category),
      )
  }
  let expenses = null
  let expenseTotals = null
  if (
    can(request, 'expense:view') ||
    can(request, 'expense:approve') ||
    can(request, 'expense:pay')
  ) {
    const list = db.expenses
      .filter((c) => c.stage !== 'open')
      .flatMap((c) => {
        const emp = db.employees.find((x) => x.id === c.employeeId)
        return costLines(c)
          .filter((l) => l.projectId === project.id)
          .map((l) => ({
            claimId: c.id,
            kind: c.kind,
            number: c.number,
            employeeCode: emp?.code ?? '',
            employeeName: emp?.name ?? '',
            expenseDate: l.date,
            category: l.category,
            description: l.description,
            amount: l.amount,
            currency: c.currency,
            status: c.stage,
            orderNumber: db.orders.find((o) => o.id === l.orderId)?.number ?? null,
          }))
      })
      .sort(
        (a, b) => b.expenseDate.localeCompare(a.expenseDate) || a.number.localeCompare(b.number),
      )
    expenses = list
    const currencies = [...new Set(list.map((e) => e.currency))]
    // JPY は整数（他の通貨は扱わない演示）
    expenseTotals = currencies.map((currency) => ({
      currency,
      amount: String(
        list.filter((e) => e.currency === currency).reduce((s, e) => s + Number(e.amount), 0),
      ),
    }))
  }
  const approvedHours = work ? sumHours(work.filter((w) => w.approved).map((w) => w.hours)) : null
  const pendingHours = work ? sumHours(work.filter((w) => !w.approved).map((w) => w.hours)) : null
  return { work, approvedHours, pendingHours, expenses, expenseTotals }
}
const orderCount = (id: string) => db.orders.filter((o) => o.projectId === id).length
const withCount = (p: Project): Project => ({ ...p, orderCount: orderCount(p.id) })

/** 业务规则检查（与后台 ProjectService.validate 相同）。current 为空表示新建 */
function validate(request: Request, d: ProjectFormValues, current?: Project) {
  if (d.type !== 'internal') {
    if (!d.partnerId) return mockError(request, MESSAGES.required, 400, 'partnerId')
    if (!current || current.partnerId !== d.partnerId) {
      const partner = db.partners.find((p) => p.id === d.partnerId)
      if (!partner) return mockError(request, MESSAGES.partnerNotFound, 400, 'partnerId')
      if (!partner.customer)
        return mockError(request, MESSAGES.partnerNotCustomer, 400, 'partnerId')
    }
  } else if (current && orderCount(current.id) > 0) {
    return mockError(request, MESSAGES.projectInternalHasOrders, 400, 'type')
  }
  if ((!current || current.deptId !== d.deptId) && !db.depts.some((x) => x.id === d.deptId))
    return mockError(request, MESSAGES.deptNotFound, 400, 'deptId')
  if (
    (!current || current.managerId !== d.managerId) &&
    !db.employees.some((e) => e.id === d.managerId)
  )
    return mockError(request, MESSAGES.employeeNotFound, 400, 'managerId')
  if (d.endDate && d.endDate < d.startDate)
    return mockError(request, MESSAGES.orderEndBeforeStart, 400, 'endDate')
  return undefined
}

function toProject(d: ProjectFormValues) {
  const partnerId = d.type === 'internal' ? null : (d.partnerId ?? null)
  const partner = partnerId ? db.partners.find((p) => p.id === partnerId) : undefined
  const dept = db.depts.find((x) => x.id === d.deptId)
  const manager = db.employees.find((e) => e.id === d.managerId)
  return {
    name: d.name,
    type: d.type,
    status: d.status,
    partnerId,
    partner: partner ? { code: partner.code, name: partner.name } : null,
    deptId: d.deptId,
    dept: dept ? { code: dept.code, name: dept.name } : null,
    managerId: d.managerId,
    manager: manager ? { code: manager.code, name: manager.name } : null,
    startDate: d.startDate,
    endDate: d.endDate ?? null,
    note: d.note ?? null,
  }
}

/** プロジェクト（与后台 ProjectController 相同的接口与检查） */
export const projectHandlers = [
  http.get(`${API}/projects`, async ({ request }) => {
    const denied = system.authorize(request, 'project:view')
    if (denied) return denied
    await delay(150)
    const url = new URL(request.url)
    const q = (name: string) => url.searchParams.get(name) || undefined
    const page = Number(q('page') ?? 1)
    const pageSize = Number(q('pageSize') ?? 10)
    const keyword = q('keyword')?.toLowerCase()
    const [type, status, partnerId, deptId, managerId] = [
      'type',
      'status',
      'partnerId',
      'deptId',
      'managerId',
    ].map(q)
    if (
      (type && !(PROJECT_TYPES as readonly string[]).includes(type)) ||
      (status && !(PROJECT_STATUSES as readonly string[]).includes(status))
    )
      return mockError(request, MESSAGES.badRequest, 400)
    let list = db.projects.filter((p) => {
      const partner = db.partners.find((x) => x.id === p.partnerId)
      return (
        (!keyword ||
          [
            p.number,
            p.name,
            partner?.code,
            partner?.name,
            partner?.nameKana,
            partner?.shortName,
            ...ownerTexts(p.managerId),
          ]
            .filter((v): v is string => !!v)
            .some((v) => v.toLowerCase().includes(keyword))) &&
        (!type || p.type === type) &&
        (!status || p.status === status) &&
        (!partnerId || p.partnerId === partnerId) &&
        (!deptId || p.deptId === deptId) &&
        (!managerId || p.managerId === managerId)
      )
    })
    const [key, dir] = (q('sort') ?? 'number.desc').split('.') as [keyof Project, string]
    list = [...list].sort((a, b) => {
      const x = String(a[key] ?? '')
      const y = String(b[key] ?? '')
      return (x > y ? 1 : x < y ? -1 : a.id.localeCompare(b.id)) * (dir === 'desc' ? -1 : 1)
    })
    return HttpResponse.json({
      list: list.slice((page - 1) * pageSize, page * pageSize).map(withCount),
      total: list.length,
      page,
      pageSize,
    })
  }),
  http.get(`${API}/projects/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'project:view')
    if (denied) return denied
    const project = findProject(params.id)
    return project
      ? HttpResponse.json(withCount(project))
      : mockError(request, MESSAGES.projectNotFound, 404)
  }),
  http.get(`${API}/projects/:id/actuals`, ({ params, request }) => {
    const denied = system.authorize(request, 'project:view')
    if (denied) return denied
    const project = findProject(params.id)
    return project
      ? HttpResponse.json(actualsOf(request, project))
      : mockError(request, MESSAGES.projectNotFound, 404)
  }),
  http.post(`${API}/projects`, async ({ request }) => {
    const denied = system.authorize(request, 'project:edit')
    if (denied) return denied
    await delay(150)
    const data = (await request.json()) as ProjectFormValues
    const invalid = validate(request, data)
    if (invalid) return invalid
    const project: Project = {
      ...toProject(data),
      id: `pj-new-${db.nextId++}`,
      number: projectNumber(
        nextInYear(
          db.projects.map((p) => p.number),
          'P',
          data.startDate,
        ),
        data.startDate,
      ),
      orderCount: 0,
      version: 0,
      ...system.created(request),
    }
    db.projects.push(project)
    system.audit(request, {
      action: 'project.create',
      targetType: 'project',
      targetId: project.id,
      after: project,
    })
    return HttpResponse.json(project, { status: 201 })
  }),
  http.put(`${API}/projects/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'project:edit')
    if (denied) return denied
    await delay(150)
    const data = (await request.json()) as ProjectFormValues
    const before = findProject(params.id)
    if (!before) return mockError(request, MESSAGES.projectNotFound, 404)
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const invalid = validate(request, data, before)
    if (invalid) return invalid
    const project: Project = {
      ...before,
      ...toProject(data),
      version: before.version + 1,
      ...system.touched(request),
    }
    db.projects = db.projects.map((p) => (p.id === before.id ? project : p))
    system.audit(request, {
      action: 'project.update',
      targetType: 'project',
      targetId: project.id,
      before,
      after: project,
    })
    return HttpResponse.json(withCount(project))
  }),
  http.delete(`${API}/projects/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'project:edit')
    if (denied) return denied
    const before = findProject(params.id)
    if (!before) return mockError(request, MESSAGES.projectNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    if (orderCount(before.id) > 0) return mockError(request, MESSAGES.projectHasOrders, 409)
    if (
      db.workMonths.some((m) => m.entries.some((e) => e.projectId === before.id)) ||
      db.expenses.some((c) => costLines(c).some((l) => l.projectId === before.id)) ||
      db.purchases.some((p) => p.projectId === before.id)
    )
      return mockError(request, MESSAGES.projectInUse, 409)
    db.projects = db.projects.filter((p) => p.id !== before.id)
    system.audit(request, {
      action: 'project.delete',
      targetType: 'project',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
]
