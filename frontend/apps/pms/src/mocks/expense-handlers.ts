import { delay, http, HttpResponse } from 'msw'
import { checkAmountScale, checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, system } from '@/mocks/db'
import {
  expenseNumber,
  sumLineAmounts,
  type MockExpense,
  type MockTravelLine,
  type MockTravelRule,
} from '@/mocks/expense-data'
import { fill } from '@/mocks/invoice-issue'
import { MESSAGES } from '@/mocks/messages'
import { zenginFile } from '@/mocks/zengin'
import { selfAndDescendants } from '@/mocks/worktime-handlers'
import {
  EXPENSE_APPROVAL_TYPE,
  EXPENSE_STATES,
  type Expense,
  type ExpenseFormValues,
  type ExpensePayload,
  type ExpenseState,
} from '@/types/expense'
import type { TravelFormValues, TravelRuleFormValues } from '@/types/travel-expense'

const API = '*/api'

/** 与后台 ExpenseService 一致：经费精算的申请人是正社员・契约社员 */
const ELIGIBLE = new Set(['regular', 'contract'])

const can = (request: Request, permission: string) => system.authorize(request, permission) === null
const canViewAll = (request: Request) =>
  can(request, 'expense:view') || can(request, 'expense:approve') || can(request, 'expense:pay')
const me = (request: Request) => {
  const userId = system.currentUser(request)?.id
  return userId ? db.employees.find((e) => e.userId === userId) : undefined
}
const isOwner = (request: Request, c: MockExpense) => me(request)?.id === c.employeeId
const forbidden = (request: Request) => mockError(request, 'forbidden', 403)
const subject = (id: string) => `expense:${id}`
const findClaim = (id: unknown) => db.expenses.find((c) => c.id === id)
/** 画面のパス（通知のリンク） */
const linkOf = (c: MockExpense) =>
  `${c.kind === 'travel' ? '/travel-expenses' : '/expenses'}/${c.id}`

/** 日付に適用される旅費規程（適用開始月の新しい順に探す） */
const ruleOn = (date: string) =>
  [...db.travelRules]
    .sort((a, b) => b.startMonth.localeCompare(a.startMonth))
    .find((r) => r.startMonth <= date.slice(0, 7))

const refNames = (l: { orderId?: string | null; projectId?: string | null }) => {
  const o = db.orders.find((x) => x.id === l.orderId)
  const p = db.projects.find((x) => x.id === l.projectId)
  return {
    orderNumber: o?.number ?? null,
    orderTitle: o?.title ?? null,
    projectNumber: p?.number ?? null,
    projectName: p?.name ?? null,
  }
}

/** 状態：経理確認済み / 承認済み / 承認中 / 差し戻し / 未申請（与后台 ExpenseService.state 一致） */
function stateOf(c: MockExpense): ExpenseState {
  if (c.stage !== 'open') return c.stage
  const a = system.activeApproval(EXPENSE_APPROVAL_TYPE, subject(c.id))
  if (!a) return 'open'
  return a.status === 'returned' ? 'returned' : 'pending'
}

function present(request: Request, c: MockExpense): Expense {
  const e = db.employees.find((x) => x.id === c.employeeId)
  const state = stateOf(c)
  const approval =
    c.stage === 'open' ? system.activeApproval(EXPENSE_APPROVAL_TYPE, subject(c.id)) : undefined
  const dates = (
    c.kind === 'travel' ? c.travelLines.map((l) => l.lineDate) : c.lines.map((l) => l.expenseDate)
  ).sort()
  const { stage: _stage, ...rest } = c
  return {
    ...rest,
    lines: c.lines.map((l) => ({ ...l, ...refNames(l) })),
    travelLines: c.travelLines.map((l) => {
      const limit = l.type === 'lodging' ? ruleOn(l.lineDate)?.lodgingLimit : null
      return {
        ...l,
        ...refNames(l),
        overLimit: !!limit && Number(l.amount) > Number(limit),
      }
    }),
    employeeCode: e?.code ?? '',
    employeeName: e?.name ?? '',
    deptName: db.depts.find((d) => d.id === e?.deptId)?.name ?? null,
    status: state,
    approval: approval ? { id: approval.id, status: state, version: approval.version } : null,
    firstDate: dates[0] ?? '',
    lastDate: dates.at(-1) ?? '',
    editable: isOwner(request, c) && (state === 'open' || state === 'returned'),
    confirmable: can(request, 'expense:pay') && state === 'approved',
  }
}

/** 入力内容の検査と保存形式への変換（与后台 ExpenseService.write 一致） */
function toClaim(
  request: Request,
  body: ExpenseFormValues,
  current: MockExpense | undefined,
): Response | Partial<MockExpense> {
  const currency = system.resolveCurrency(request, body.currency)
  if (currency instanceof Response) return currency
  if (!body.title?.trim()) return mockError(request, MESSAGES.required, 400, 'title')
  if (!body.lines?.length) return mockError(request, MESSAGES.required, 400, 'lines')
  for (const [i, l] of body.lines.entries()) {
    // 交通費・宿泊費は旅費交通費精算で申請する
    if (l.category === 'transport' || l.category === 'lodging')
      return mockError(request, MESSAGES.expenseCategoryTravel, 400, `lines[${i}].category`)
    const invalid = checkAmountScale(request, l.amount, currency)
    if (invalid) return invalid
    const order = l.orderId ? db.orders.find((o) => o.id === l.orderId) : undefined
    if (l.orderId && !order)
      return mockError(request, MESSAGES.orderNotFound, 400, `lines[${i}].orderId`)
    if (order && l.projectId && l.projectId !== order.projectId)
      return mockError(request, MESSAGES.expenseOrderProject, 400, `lines[${i}].projectId`)
    if (!order && l.projectId && !db.projects.some((p) => p.id === l.projectId))
      return mockError(request, MESSAGES.projectNotFound, 400, `lines[${i}].projectId`)
  }
  const known = new Set(current?.files.map((f) => f.id) ?? [])
  const ids = [...new Set(body.files ?? [])]
  if (ids.some((id) => !known.has(id) && !system.state.files.has(id)))
    return mockError(request, MESSAGES.fileNotFound, 400, 'files')
  const lines = body.lines
    .map((l) => ({
      expenseDate: l.expenseDate,
      category: l.category,
      description: l.description.trim(),
      payee: l.payee?.trim() || null,
      amount: l.amount,
      note: l.note?.trim() || null,
      orderId: l.orderId || null,
      // 受注の経費は受注のプロジェクト
      projectId:
        (l.orderId && db.orders.find((o) => o.id === l.orderId)?.projectId) || l.projectId || null,
    }))
    .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate))
  return {
    title: body.title.trim(),
    currency,
    note: body.note?.trim() || null,
    lines,
    totalAmount: sumLineAmounts(lines),
    files: ids
      .map((id) => current?.files.find((f) => f.id === id) ?? system.state.files.get(id)?.info)
      .filter((f) => !!f),
  }
}

/** 旅費交通費の検査と金額の計算（与后台 ExpenseService.writeTravel 一致） */
function toTravel(
  request: Request,
  body: TravelFormValues,
  current: MockExpense | undefined,
): Response | Partial<MockExpense> {
  const month = current?.month ?? body.month
  if (!body.lines?.length) return mockError(request, MESSAGES.required, 400, 'lines')
  const lines: MockTravelLine[] = []
  const perDiemDays = new Set<string>()
  for (const [i, l] of body.lines.entries()) {
    const field = `lines[${i}].`
    if (!l.lineDate.startsWith(`${month}-`))
      return mockError(request, MESSAGES.travelLineMonth, 400, `${field}lineDate`)
    const order = l.orderId ? db.orders.find((o) => o.id === l.orderId) : undefined
    if (l.orderId && !order)
      return mockError(request, MESSAGES.orderNotFound, 400, `${field}orderId`)
    if (order && l.projectId && l.projectId !== order.projectId)
      return mockError(request, MESSAGES.expenseOrderProject, 400, `${field}projectId`)
    if (!order && l.projectId && !db.projects.some((p) => p.id === l.projectId))
      return mockError(request, MESSAGES.projectNotFound, 400, `${field}projectId`)
    let unit: string | null | undefined
    let amount: string
    if (l.type === 'transport') {
      for (const name of ['transport', 'fromPlace', 'toPlace', 'amount'] as const)
        if (!l[name]) return mockError(request, MESSAGES.required, 400, `${field}${name}`)
      unit = l.amount!
      amount = String(Number(unit) * (l.roundTrip ? 2 : 1))
    } else if (l.type === 'lodging') {
      if (!l.amount) return mockError(request, MESSAGES.required, 400, `${field}amount`)
      unit = l.amount
      amount = unit
    } else {
      if (perDiemDays.has(l.lineDate))
        return mockError(request, MESSAGES.perDiemDuplicate, 400, `${field}type`)
      perDiemDays.add(l.lineDate)
      const rule = ruleOn(l.lineDate)
      unit = l.type === 'per_diem_day' ? rule?.perDiemDay : rule?.perDiemStay
      if (!unit) return mockError(request, MESSAGES.perDiemNotSet, 400, `${field}type`)
      amount = unit
    }
    const invalid = checkAmountScale(request, unit, 'JPY')
    if (invalid) return invalid
    const transport = l.type === 'transport'
    lines.push({
      lineDate: l.lineDate,
      type: l.type,
      transport: transport ? (l.transport ?? null) : null,
      fromPlace: transport ? (l.fromPlace?.trim() ?? null) : null,
      toPlace: transport ? (l.toPlace?.trim() ?? null) : null,
      roundTrip: transport && !!l.roundTrip,
      unitAmount: unit,
      amount,
      purpose: l.purpose.trim(),
      note: l.note?.trim() || null,
      orderId: l.orderId || null,
      projectId: order?.projectId || l.projectId || null,
    })
  }
  lines.sort((a, b) => a.lineDate.localeCompare(b.lineDate))
  const known = new Set(current?.files.map((f) => f.id) ?? [])
  const ids = [...new Set(body.files ?? [])]
  if (ids.some((id) => !known.has(id) && !system.state.files.has(id)))
    return mockError(request, MESSAGES.fileNotFound, 400, 'files')
  return {
    title: `旅費交通費 ${month}`,
    currency: 'JPY',
    month,
    note: body.note?.trim() || null,
    travelLines: lines,
    totalAmount: sumLineAmounts(lines),
    files: ids
      .map((id) => current?.files.find((f) => f.id === id) ?? system.state.files.get(id)?.info)
      .filter((f) => !!f),
  }
}

/** 変更できるか：未申請・差し戻しだけ（与后台 ExpenseService.checkEditable 一致） */
function notEditable(request: Request, c: MockExpense) {
  if (c.stage !== 'open') return mockError(request, MESSAGES.expenseNotOpen, 409)
  if (stateOf(c) === 'pending') return mockError(request, MESSAGES.expensePending, 409)
  return null
}

function summary(c: MockExpense) {
  const e = db.employees.find((x) => x.id === c.employeeId)
  return `${c.number} ${e?.name ?? ''} ${c.title} ${c.currency} ${c.totalAmount}`
}

/** 承認されたとき（db.ts の approvalTypes から呼ぶ）：申請後に変更されていたら承認しない。経理に確認を依頼する */
export function approveExpense(p: ExpensePayload, request: Request) {
  const c = findClaim(p.claimId)
  if (!c || c.version !== p.version || c.stage !== 'open')
    return mockError(request, MESSAGES.approvalTargetChanged, 409)
  Object.assign(c, {
    stage: 'approved',
    approvedAt: new Date().toISOString(),
    approvedByName: system.currentUser(request)?.name ?? null,
    version: c.version + 1,
  })
  const applicant = db.employees.find((e) => e.id === c.employeeId)?.name ?? ''
  system.notify(request, system.permissionRecipients('expense:pay'), {
    type: 'expense.approved',
    title: {
      'zh-CN': `经费精算 ${c.number}（${applicant}：${c.title}）已承认，请确认内容`,
      ja: `経費精算 ${c.number}（${applicant}：${c.title}）が承認されました。内容を確認してください`,
      en: `Expense claim ${c.number} (${applicant}: ${c.title}) was approved. Please check it`,
    },
    link: linkOf(c),
  })
}

/** 旅費規程の表示形式：endMonth は次の設定の前月 */
function presentRules() {
  const sorted = [...db.travelRules].sort((a, b) => b.startMonth.localeCompare(a.startMonth))
  return sorted.map((r, i) => {
    const next = sorted[i - 1]?.startMonth
    let endMonth: string | null = null
    if (next) {
      const [y, m] = next.split('-').map(Number)
      const d = new Date(Date.UTC(y, m - 2, 1))
      endMonth = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
    }
    return { ...r, endMonth }
  })
}

function ruleValues(request: Request, body: TravelRuleFormValues, id?: string) {
  if (!body.startMonth) return mockError(request, MESSAGES.required, 400, 'startMonth')
  if (db.travelRules.some((r) => r.startMonth === body.startMonth && r.id !== id))
    return mockError(request, MESSAGES.travelRuleExists, 409, 'startMonth')
  for (const name of ['perDiemDay', 'perDiemStay', 'lodgingLimit'] as const) {
    const invalid = checkAmountScale(request, body[name], 'JPY')
    if (invalid) return invalid
  }
  return {
    startMonth: body.startMonth,
    perDiemDay: body.perDiemDay ?? null,
    perDiemStay: body.perDiemStay ?? null,
    lodgingLimit: body.lodgingLimit ?? null,
    note: body.note?.trim() || null,
  }
}

const travelRuleHandlers = [
  http.get(`${API}/travel-rules`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    return HttpResponse.json(presentRules())
  }),
  http.post(`${API}/travel-rules`, async ({ request }) => {
    const denied = system.authorize(request, 'expense:pay')
    if (denied) return denied
    const values = ruleValues(request, (await request.json()) as TravelRuleFormValues)
    if (values instanceof Response) return values
    const rule: MockTravelRule = {
      ...values,
      id: `trule-new-${db.nextId++}`,
      currency: 'JPY',
      version: 0,
      ...system.created(request),
    }
    db.travelRules.push(rule)
    return HttpResponse.json(
      presentRules().find((r) => r.id === rule.id),
      { status: 201 },
    )
  }),
  http.put(`${API}/travel-rules/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'expense:pay')
    if (denied) return denied
    const rule = db.travelRules.find((r) => r.id === params.id)
    if (!rule) return mockError(request, MESSAGES.travelRuleNotFound, 404)
    const body = (await request.json()) as TravelRuleFormValues
    const conflict = checkVersion(request, rule, body)
    if (conflict) return conflict
    const values = ruleValues(request, body, rule.id)
    if (values instanceof Response) return values
    Object.assign(rule, values, { version: rule.version + 1, ...system.touched(request) })
    return HttpResponse.json(presentRules().find((r) => r.id === rule.id))
  }),
  http.delete(`${API}/travel-rules/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'expense:pay')
    if (denied) return denied
    const rule = db.travelRules.find((r) => r.id === params.id)
    if (!rule) return mockError(request, MESSAGES.travelRuleNotFound, 404)
    const conflict = checkVersion(request, rule, versionParam(request))
    if (conflict) return conflict
    db.travelRules = db.travelRules.filter((r) => r.id !== rule.id)
    return new HttpResponse(null, { status: 204 })
  }),
]

/** 旅費交通費精算の新規・修正（本人、1 人 1 か月 1 件） */
const travelHandlers = [
  http.post(`${API}/expenses/travel`, async ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const employee = me(request)
    if (!employee || !ELIGIBLE.has(employee.type))
      return mockError(request, MESSAGES.expenseNotEligible, 400)
    const body = (await request.json()) as TravelFormValues
    if (
      db.expenses.some(
        (c) => c.kind === 'travel' && c.employeeId === employee.id && c.month === body.month,
      )
    )
      return mockError(request, MESSAGES.travelMonthExists, 409, 'month')
    const data = toTravel(request, body, undefined)
    if (data instanceof Response) return data
    const claim = {
      ...data,
      id: `ex-new-${db.nextId++}`,
      version: 0,
      number: expenseNumber(db.nextTravelNo++, 'travel'),
      employeeId: employee.id,
      kind: 'travel',
      lines: [],
      stage: 'open',
      approvedAt: null,
      approvedByName: null,
      confirmedAt: null,
      confirmedByName: null,
      paidOn: null,
      paidAt: null,
      paidByName: null,
      ...system.created(request),
    } as MockExpense
    db.expenses.push(claim)
    system.audit(request, {
      action: 'expense.create',
      targetType: 'expense',
      targetId: claim.id,
      after: claim,
    })
    return HttpResponse.json(present(request, claim), { status: 201 })
  }),
  http.put(`${API}/expenses/travel/:id`, async ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const before = findClaim(params.id)
    if (!before) return mockError(request, MESSAGES.expenseNotFound, 404)
    if (!isOwner(request, before)) return forbidden(request)
    if (before.kind !== 'travel') return mockError(request, MESSAGES.badRequest, 400)
    const body = (await request.json()) as TravelFormValues
    const conflict = checkVersion(request, before, body)
    if (conflict) return conflict
    const locked = notEditable(request, before)
    if (locked) return locked
    if (body.month !== before.month)
      return mockError(request, MESSAGES.travelMonthFixed, 400, 'month')
    const data = toTravel(request, body, before)
    if (data instanceof Response) return data
    const after: MockExpense = {
      ...before,
      ...data,
      version: before.version + 1,
      ...system.touched(request),
    }
    db.expenses = db.expenses.map((c) => (c.id === after.id ? after : c))
    system.audit(request, {
      action: 'expense.update',
      targetType: 'expense',
      targetId: after.id,
      before,
      after,
    })
    return HttpResponse.json(present(request, after))
  }),
]

export const expenseHandlers = [
  ...travelRuleHandlers,
  ...travelHandlers,
  http.get(`${API}/expenses`, async ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const url = new URL(request.url)
    const q = (name: string) => url.searchParams.get(name) || undefined
    const page = Number(q('page') ?? 1)
    const pageSize = Number(q('pageSize') ?? 20)
    const keyword = q('keyword')?.toLowerCase()
    const status = q('status')
    if (status && !(EXPENSE_STATES as readonly string[]).includes(status))
      return mockError(request, MESSAGES.badRequest, 400)
    const all = canViewAll(request) && q('mine') !== 'true'
    const mine = me(request)?.id
    const employeeId = q('employeeId')
    const deptId = q('deptId')
    const depts = deptId ? selfAndDescendants(deptId) : null
    const paidOn = q('paidOn')
    const kind = q('kind')
    let list = db.expenses.filter((c) => {
      const e = db.employees.find((x) => x.id === c.employeeId)
      return (
        (all || (!!mine && c.employeeId === mine)) &&
        (!employeeId || c.employeeId === employeeId) &&
        (!depts || (!!e?.deptId && depts.has(e.deptId))) &&
        (!keyword || [c.number, c.title].some((v) => v.toLowerCase().includes(keyword))) &&
        (!status || stateOf(c) === status) &&
        (!paidOn || c.paidOn === paidOn) &&
        (!kind || c.kind === kind)
      )
    })
    const [key, dir] = (q('sort') ?? 'updatedAt.desc').split('.') as [keyof MockExpense, string]
    const value = (c: MockExpense) =>
      key === 'totalAmount' ? Number(c.totalAmount) : String(c[key] ?? '')
    list = [...list].sort((a, b) => {
      const x = value(a)
      const y = value(b)
      return (x > y ? 1 : x < y ? -1 : a.id.localeCompare(b.id)) * (dir === 'desc' ? -1 : 1)
    })
    return HttpResponse.json({
      list: list.slice((page - 1) * pageSize, page * pageSize).map((c) => present(request, c)),
      total: list.length,
      page,
      pageSize,
    })
  }),
  // 全銀データ：同じ支払日の支払済み（円建て）を申請者ごとに合計、振込先は社員の振込口座
  http.get(`${API}/expenses/zengin`, ({ request }) => {
    const denied =
      system.authorize(request, 'expense:pay') ?? system.authorize(request, 'employee:bank')
    if (denied) return denied
    const ids = [...new Set(new URL(request.url).searchParams.getAll('ids'))]
    if (ids.length === 0) return mockError(request, MESSAGES.zenginEmpty, 400)
    const claims = ids.map(findClaim)
    if (claims.some((c) => !c)) return mockError(request, MESSAGES.expenseNotFound, 404)
    const list = claims as MockExpense[]
    if (list.some((c) => c.stage !== 'paid'))
      return mockError(request, MESSAGES.expenseNotPaid, 400)
    if (list.some((c) => c.currency !== 'JPY'))
      return mockError(request, MESSAGES.zenginCurrency, 400)
    if (new Set(list.map((c) => c.paidOn)).size > 1)
      return mockError(request, MESSAGES.zenginDateMixed, 400)
    if (!db.company.payer) return mockError(request, MESSAGES.zenginPayerMissing, 400)
    const totals = new Map<string, number>()
    for (const c of list)
      totals.set(c.employeeId, (totals.get(c.employeeId) ?? 0) + Number(c.totalAmount))
    const employees = [...totals.keys()]
      .map((id) => db.employees.find((e) => e.id === id)!)
      .sort((a, b) => a.code.localeCompare(b.code))
    const missing = employees.find((e) => !db.bankAccounts.some((a) => a.employeeId === e.id))
    if (missing) return mockError(request, fill(MESSAGES.zenginAccountMissing, missing.name), 400)
    const date = list[0].paidOn!
    const text = zenginFile(
      date,
      employees.map((e) => ({
        account: db.bankAccounts.find((a) => a.employeeId === e.id)!,
        amount: String(totals.get(e.id)),
      })),
    )
    return new HttpResponse(text, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="zengin-${date.replaceAll('-', '')}.txt"`,
      },
    })
  }),
  // 支払の登録：経理確認済みを支払済みにし、本人に支払日を通知
  http.post(`${API}/expenses/pay`, async ({ request }) => {
    const denied = system.authorize(request, 'expense:pay')
    if (denied) return denied
    await delay(200)
    const body = (await request.json()) as { ids?: string[]; paidOn?: string | null }
    if (!body.paidOn) return mockError(request, MESSAGES.required, 400, 'paidOn')
    const ids = [...new Set(body.ids ?? [])]
    if (ids.length === 0) return mockError(request, MESSAGES.required, 400, 'ids')
    const claims = ids.map(findClaim)
    if (claims.some((c) => !c)) return mockError(request, MESSAGES.expenseNotFound, 404)
    const list = claims as MockExpense[]
    if (list.some((c) => c.stage !== 'confirmed'))
      return mockError(request, MESSAGES.expenseNotConfirmed, 409)
    const paidAt = new Date().toISOString()
    const paidByName = system.currentUser(request)?.name ?? null
    for (const c of list) {
      Object.assign(c, {
        stage: 'paid',
        paidOn: body.paidOn,
        paidAt,
        paidByName,
        version: c.version + 1,
        ...system.touched(request),
      })
      const userId = db.employees.find((e) => e.id === c.employeeId)?.userId
      if (userId)
        system.notify(request, [userId], {
          type: 'expense.paid',
          title: {
            'zh-CN': `经费精算 ${c.number}（${c.title}）将于 ${body.paidOn} 支付`,
            ja: `経費精算 ${c.number}（${c.title}）を ${body.paidOn} に支払います`,
            en: `Expense claim ${c.number} (${c.title}) will be paid on ${body.paidOn}`,
          },
          link: linkOf(c),
        })
    }
    return HttpResponse.json({ count: list.length })
  }),
  // 支払の取消：支払済み → 経理確認済み
  http.post(`${API}/expenses/:id/cancel-payment`, async ({ params, request }) => {
    const denied = system.authorize(request, 'expense:pay')
    if (denied) return denied
    await delay(200)
    const c = findClaim(params.id)
    if (!c) return mockError(request, MESSAGES.expenseNotFound, 404)
    const conflict = checkVersion(request, c, (await request.json()) as { version: number })
    if (conflict) return conflict
    if (c.stage !== 'paid') return mockError(request, MESSAGES.expenseNotPaid, 409)
    Object.assign(c, {
      stage: 'confirmed',
      paidOn: null,
      paidAt: null,
      paidByName: null,
      version: c.version + 1,
      ...system.touched(request),
    })
    return HttpResponse.json(present(request, c))
  }),
  http.get(`${API}/expenses/:id`, ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const c = findClaim(params.id)
    if (!c) return mockError(request, MESSAGES.expenseNotFound, 404)
    if (!isOwner(request, c) && !canViewAll(request)) return forbidden(request)
    return HttpResponse.json(present(request, c))
  }),
  http.post(`${API}/expenses`, async ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const employee = me(request)
    if (!employee || !ELIGIBLE.has(employee.type))
      return mockError(request, MESSAGES.expenseNotEligible, 400)
    const data = toClaim(request, (await request.json()) as ExpenseFormValues, undefined)
    if (data instanceof Response) return data
    const claim = {
      ...data,
      id: `ex-new-${db.nextId++}`,
      version: 0,
      number: expenseNumber(db.nextExpenseNo++),
      employeeId: employee.id,
      kind: 'expense',
      month: null,
      travelLines: [],
      stage: 'open',
      approvedAt: null,
      approvedByName: null,
      confirmedAt: null,
      confirmedByName: null,
      paidOn: null,
      paidAt: null,
      paidByName: null,
      ...system.created(request),
    } as MockExpense
    db.expenses.push(claim)
    system.audit(request, {
      action: 'expense.create',
      targetType: 'expense',
      targetId: claim.id,
      after: claim,
    })
    return HttpResponse.json(present(request, claim), { status: 201 })
  }),
  http.put(`${API}/expenses/:id`, async ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const before = findClaim(params.id)
    if (!before) return mockError(request, MESSAGES.expenseNotFound, 404)
    if (!isOwner(request, before)) return forbidden(request)
    if (before.kind !== 'expense') return mockError(request, MESSAGES.badRequest, 400)
    const body = (await request.json()) as ExpenseFormValues
    const conflict = checkVersion(request, before, body)
    if (conflict) return conflict
    const locked = notEditable(request, before)
    if (locked) return locked
    const data = toClaim(request, body, before)
    if (data instanceof Response) return data
    const after: MockExpense = {
      ...before,
      ...data,
      version: before.version + 1,
      ...system.touched(request),
    }
    db.expenses = db.expenses.map((c) => (c.id === after.id ? after : c))
    system.audit(request, {
      action: 'expense.update',
      targetType: 'expense',
      targetId: after.id,
      before,
      after,
    })
    return HttpResponse.json(present(request, after))
  }),
  http.delete(`${API}/expenses/:id`, async ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const before = findClaim(params.id)
    if (!before) return mockError(request, MESSAGES.expenseNotFound, 404)
    if (!isOwner(request, before)) return forbidden(request)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    const locked = notEditable(request, before)
    if (locked) return locked
    db.expenses = db.expenses.filter((c) => c.id !== before.id)
    system.audit(request, {
      action: 'expense.delete',
      targetType: 'expense',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
  // 承認申請（本人）
  http.post(`${API}/expenses/:id/approval`, async ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const c = findClaim(params.id)
    if (!c) return mockError(request, MESSAGES.expenseNotFound, 404)
    if (!isOwner(request, c)) return forbidden(request)
    const body = (await request.json()) as { version: number }
    const conflict = checkVersion(request, c, body)
    if (conflict) return conflict
    if (c.stage !== 'open') return mockError(request, MESSAGES.expenseNotOpen, 409)
    const payload: ExpensePayload = { claimId: c.id, version: c.version }
    return system.submitApproval(request, EXPENSE_APPROVAL_TYPE, {
      summary: summary(c),
      payload: { ...payload },
      subjectKey: subject(c.id),
    })
  }),
  // 差し戻し後の再申請：修正後の最新の内容で申請し直す（本人）
  http.put(`${API}/expenses/approvals/:approvalId`, async ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const { version } = (await request.json()) as { version: number }
    const current = system.approvalPayload(String(params.approvalId)) as ExpensePayload | undefined
    const c = current && findClaim(current.claimId)
    if (!c) return mockError(request, MESSAGES.expenseNotFound, 404)
    if (!isOwner(request, c)) return forbidden(request)
    if (c.stage !== 'open') return mockError(request, MESSAGES.expenseNotOpen, 409)
    return system.resubmitApproval(request, String(params.approvalId), version, {
      summary: summary(c),
      payload: { claimId: c.id, version: c.version },
    })
  }),
  // 経理の確認：承認済み → 確認済み
  http.post(`${API}/expenses/:id/confirm`, async ({ params, request }) => {
    const denied = system.authorize(request, 'expense:pay')
    if (denied) return denied
    await delay(200)
    const c = findClaim(params.id)
    if (!c) return mockError(request, MESSAGES.expenseNotFound, 404)
    const conflict = checkVersion(request, c, (await request.json()) as { version: number })
    if (conflict) return conflict
    if (c.stage !== 'approved') return mockError(request, MESSAGES.expenseNotApproved, 409)
    Object.assign(c, {
      stage: 'confirmed',
      confirmedAt: new Date().toISOString(),
      confirmedByName: system.currentUser(request)?.name ?? null,
      version: c.version + 1,
      ...system.touched(request),
    })
    return HttpResponse.json(present(request, c))
  }),
  // 経理の差し戻し：承認済み（確認前）を未申請に戻し、理由を本人に通知する
  http.post(`${API}/expenses/:id/return`, async ({ params, request }) => {
    const denied = system.authorize(request, 'expense:pay')
    if (denied) return denied
    await delay(200)
    const c = findClaim(params.id)
    if (!c) return mockError(request, MESSAGES.expenseNotFound, 404)
    const body = (await request.json()) as { version: number; reason?: string }
    const conflict = checkVersion(request, c, body)
    if (conflict) return conflict
    if (c.stage !== 'approved') return mockError(request, MESSAGES.expenseNotApproved, 409)
    const reason = body.reason?.trim() ?? ''
    if (!reason) return mockError(request, MESSAGES.required, 400, 'reason')
    Object.assign(c, {
      stage: 'open',
      approvedAt: null,
      approvedByName: null,
      version: c.version + 1,
      ...system.touched(request),
    })
    const userId = db.employees.find((e) => e.id === c.employeeId)?.userId
    if (userId)
      system.notify(request, [userId], {
        type: 'expense.returned',
        title: {
          'zh-CN': `经费精算 ${c.number}（${c.title}）被经理退回：${reason}`,
          ja: `経費精算 ${c.number}（${c.title}）が経理から差し戻されました：${reason}`,
          en: `Expense claim ${c.number} (${c.title}) was returned by accounting: ${reason}`,
        },
        link: linkOf(c),
      })
    return HttpResponse.json(present(request, c))
  }),
]
