import { delay, http, HttpResponse } from 'msw'
import { checkVersion, mockError } from '@sorark/raku/mocks'
import { db, system, today } from '@/mocks/db'
import { mockInvoicePdf } from '@/mocks/invoice-pdf'
import { MESSAGES } from '@/mocks/messages'
import {
  assignmentsOf,
  DEFAULT_SHIFTS,
  hoursOf,
  monthEnd,
  toMinutes,
  totalOf,
  totalsOf,
  utilizationOf,
  type MockShift,
  type MockWorkMonth,
  type StoredWorkEntry,
} from '@/mocks/worktime-data'
import { isWeekend, leaveEligible, overtimeMinutes } from '@/mocks/attendance-data'
import { leaveShortage, paidLeaveBalance } from '@/mocks/attendance-handlers'
import type { Employee } from '@/types/employee'
import {
  isFullDayLeave,
  isLeave,
  MAX_WORK_SHIFTS,
  needsProject,
  WORK_MONTH_STATES,
  WORKTIME_APPROVAL_TYPE,
  type OrderWorkActual,
  type WorkMonth,
  type WorkMonthFormValues,
  type WorkMonthPayload,
  type WorkMonthRow,
  type WorkMonthState,
} from '@/types/worktime'

const API = '*/api'

const can = (request: Request, permission: string) => system.authorize(request, permission) === null
const isSelf = (request: Request, e: Employee) =>
  !!e.userId && e.userId === system.currentUser(request)?.id
const canView = (request: Request, e: Employee) =>
  isSelf(request, e) || can(request, 'worktime:view') || can(request, 'worktime:approve')
const canEdit = (request: Request, e: Employee) =>
  isSelf(request, e) || can(request, 'worktime:edit')
const forbidden = (request: Request) => mockError(request, 'forbidden', 403)

const subject = (id: string) => `worktime:${id}`
const findMonth = (employeeId: string, month: string) =>
  db.workMonths.find((m) => m.employeeId === employeeId && m.month === month)

/** yyyy-MM（省略時は今月）。形式が違うときは null */
const monthParam = (request: Request) => {
  const value = new URL(request.url).searchParams.get('month')?.trim()
  if (!value) return today().slice(0, 7)
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : null
}

/** 状態：承認済み / 承認中 / 差し戻し / 未提出（与后台 WorkTimeService.state 一致） */
function stateOf(m: MockWorkMonth | undefined): WorkMonthState {
  if (m?.approved) return 'approved'
  const a = m && system.activeApproval(WORKTIME_APPROVAL_TYPE, subject(m.id))
  if (!a) return 'open'
  return a.status === 'returned' ? 'returned' : 'pending'
}

const prevMonth = (month: string) => {
  const [y, mo] = month.split('-').map(Number)
  return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`
}
/** 標準作業時間の引き継ぎ元：その月、なければ前月 */
const baseOf = (employeeId: string, month: string) =>
  findMonth(employeeId, month) ?? findMonth(employeeId, prevMonth(month))

/** その月の会社カレンダーの休日（土日以外） */
const holidaysOf = (month: string) =>
  db.holidays
    .filter((h) => h.date.startsWith(`${month}-`))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(({ date, name }) => ({ date, name }))

interface Standard {
  shifts: MockShift[]
}

/** 保存するシフト表（与后台 WorkTimeService.shifts 一致）：請求の値、省略時は今の設定、新規は前月、それもなければ既定値 */
function standardOf(
  request: Request,
  employeeId: string,
  month: string,
  body: WorkMonthFormValues,
): Standard | Response {
  const base = baseOf(employeeId, month)
  if (!body.shifts) return { shifts: base?.shifts ?? DEFAULT_SHIFTS }
  const quarter = (t: string) => toMinutes(t) % 15 === 0
  if (body.shifts.length < 1 || body.shifts.length > MAX_WORK_SHIFTS)
    return mockError(request, MESSAGES.required, 400, 'shifts')
  const shifts: MockShift[] = []
  for (const [i, s] of body.shifts.entries()) {
    const start = s.start.slice(0, 5)
    const end = s.end.slice(0, 5)
    if (!quarter(start) || !quarter(end) || end <= start)
      return mockError(request, MESSAGES.worktimeStandard, 400, `shifts[${i}].end`)
    const breaks = (s.breaks ?? [])
      .map((b) => ({ start: b.start.slice(0, 5), end: b.end.slice(0, 5) }))
      .sort((a, b) => a.start.localeCompare(b.start))
    for (const [k, b] of breaks.entries()) {
      if (
        !quarter(b.start) ||
        !quarter(b.end) ||
        b.end <= b.start ||
        (k > 0 && b.start < breaks[k - 1].end)
      )
        return mockError(request, MESSAGES.worktimeBreakPeriod, 400, `shifts[${i}].breaks`)
    }
    shifts.push({ name: s.name?.trim() || null, start, end, breaks })
  }
  return { shifts }
}

/** 社内開発・提案に選べるプロジェクト（与后台 WorkTimeService.projects 一致）：提案中・進行中と、その月の明細が指定しているもの */
function projectsOf(entries: StoredWorkEntry[]) {
  const used = new Set(entries.map((x) => x.projectId).filter(Boolean))
  return db.projects
    .filter((p) => p.status === 'proposal' || p.status === 'active' || used.has(p.id))
    .sort((a, b) => a.number.localeCompare(b.number))
    .map((p) => ({ id: p.id, number: p.number, name: p.name, internal: p.type === 'internal' }))
}

function present(request: Request, e: Employee, month: string): WorkMonth {
  const m = findMonth(e.id, month)
  const state = stateOf(m)
  const approval = m && system.activeApproval(WORKTIME_APPROVAL_TYPE, subject(m.id))
  const lines = db.orders.flatMap((o) => o.lines.map((l) => ({ l, o })))
  const entries = m?.entries ?? []
  const standard = m ?? baseOf(e.id, month)
  const total = m?.totalHours ?? '0.00'
  const overtime = m?.overtimeHours ?? '0.00'
  const holidayHours = m?.holidayHours ?? '0.00'
  const minutesOf = (h: string) => Math.round(Number(h) * 60)
  const regular = hoursOf(minutesOf(total) - minutesOf(overtime) - minutesOf(holidayHours))
  return {
    id: m?.id ?? null,
    version: m?.version ?? 0,
    employeeId: e.id,
    employeeCode: e.code,
    employeeName: e.name,
    month,
    status: state,
    approval: approval ? { id: approval.id, status: state, version: approval.version } : null,
    totalHours: total,
    ...utilizationOf(entries),
    days: new Set(entries.filter((x) => !isLeave(x.category)).map((x) => x.date)).size,
    regularHours: regular,
    overtimeHours: overtime,
    holidayHours,
    leaveDays: m?.leaveDays ?? '0.0',
    shifts: standard?.shifts ?? DEFAULT_SHIFTS,
    holidays: holidaysOf(month),
    leaveAllowed: leaveEligible(e),
    paidLeave: paidLeaveBalance(e, month),
    entries: entries.map((x) => {
      const found = lines.find(({ l }) => l.id === x.orderLineId)
      const project = x.projectId ? db.projects.find((p) => p.id === x.projectId) : undefined
      return {
        ...x,
        orderNumber: found?.o.number ?? null,
        item: found?.l.item ?? null,
        projectId: x.projectId ?? null,
        projectNumber: project?.number ?? null,
        projectName: project?.name ?? null,
      }
    }),
    files: m?.files ?? [],
    assignments: assignmentsOf(db.orders, db.partners, e.id, month),
    projects: projectsOf(entries),
    editable: canEdit(request, e) && (state === 'open' || state === 'returned'),
    reopenable: state === 'approved' && can(request, 'worktime:approve'),
    approvedAt: m?.approvedAt ?? null,
    approvedByName: m?.approvedByName ?? null,
    updatedAt: m?.updatedAt ?? null,
    updatedByName: m?.updatedByName ?? null,
  }
}

/** 明細の検査（与后台 WorkTimeService.entries 一致）。エラーは該当行の項目に表示 */
function entriesOf(
  request: Request,
  employee: Employee,
  month: string,
  body: WorkMonthFormValues,
  standard: Standard,
): StoredWorkEntry[] | Response {
  const assignments = assignmentsOf(db.orders, db.partners, employee.id, month)
  const projects = projectsOf(findMonth(employee.id, month)?.entries ?? [])
  const holidays = new Set(holidaysOf(month).map((h) => h.date))
  const field = (i: number, name: string) => `entries[${i}].${name}`
  const quarter = (t: string) => toMinutes(t) % 15 === 0
  const result: { i: number; e: StoredWorkEntry }[] = []
  for (const [i, r] of body.entries.entries()) {
    if (r.date.slice(0, 7) !== month)
      return mockError(request, MESSAGES.worktimeDateOutOfMonth, 400, field(i, 'date'))
    if (r.date < employee.hireDate || (employee.retireDate && r.date > employee.retireDate))
      return mockError(request, MESSAGES.worktimeNotEmployed, 400, field(i, 'date'))
    const holiday = isWeekend(r.date) || holidays.has(r.date)
    const note = r.note?.trim() || null
    if (isLeave(r.category)) {
      if (!leaveEligible(employee))
        return mockError(request, MESSAGES.worktimeLeaveNotEligible, 400, field(i, 'category'))
      if (holiday)
        return mockError(request, MESSAGES.worktimeLeaveHoliday, 400, field(i, 'category'))
      result.push({
        i,
        e: {
          date: r.date,
          category: r.category,
          orderLineId: null,
          startTime: null,
          endTime: null,
          breakMinutes: 0,
          hours: '0.00',
          overtimeHours: '0.00',
          holidayHours: '0.00',
          note,
          shift: 0,
        },
      })
      continue
    }
    if (!r.startTime) return mockError(request, MESSAGES.required, 400, field(i, 'startTime'))
    if (!r.endTime) return mockError(request, MESSAGES.required, 400, field(i, 'endTime'))
    const breakMinutes = r.breakMinutes ?? 0
    if (!quarter(r.startTime))
      return mockError(request, MESSAGES.worktimeQuarter, 400, field(i, 'startTime'))
    if (!quarter(r.endTime))
      return mockError(request, MESSAGES.worktimeQuarter, 400, field(i, 'endTime'))
    if (breakMinutes % 15 !== 0)
      return mockError(request, MESSAGES.worktimeQuarter, 400, field(i, 'breakMinutes'))
    if (r.endTime <= r.startTime)
      return mockError(request, MESSAGES.worktimeTimeOrder, 400, field(i, 'endTime'))
    const minutes = toMinutes(r.endTime) - toMinutes(r.startTime) - breakMinutes
    if (minutes <= 0)
      return mockError(request, MESSAGES.worktimeBreak, 400, field(i, 'breakMinutes'))
    let lineId: string | null = null
    if (r.category === 'order') {
      if (!r.orderLineId) return mockError(request, MESSAGES.required, 400, field(i, 'orderLineId'))
      const a = assignments.find((x) => x.orderLineId === r.orderLineId)
      if (!a || r.date < a.startDate || r.date > a.endDate)
        return mockError(request, MESSAGES.worktimeOrderLine, 400, field(i, 'orderLineId'))
      lineId = r.orderLineId
    }
    let projectId: string | null = null
    if (needsProject(r.category)) {
      if (!r.projectId) return mockError(request, MESSAGES.required, 400, field(i, 'projectId'))
      const p = projects.find((x) => x.id === r.projectId)
      if (!p || p.internal !== (r.category === 'internal'))
        return mockError(request, MESSAGES.worktimeProject, 400, field(i, 'projectId'))
      projectId = r.projectId
    }
    const shiftNo = r.shift ?? 0
    const shift = standard.shifts[shiftNo]
    if (!shift) return mockError(request, MESSAGES.worktimeShift, 400, field(i, 'shift'))
    const startTime = r.startTime.slice(0, 5)
    const endTime = r.endTime.slice(0, 5)
    const overtime = holiday ? 0 : overtimeMinutes(startTime, endTime, minutes, shift, shift.breaks)
    result.push({
      i,
      e: {
        date: r.date,
        category: r.category,
        orderLineId: lineId,
        projectId,
        startTime,
        endTime,
        breakMinutes,
        hours: hoursOf(minutes),
        overtimeHours: hoursOf(overtime),
        holidayHours: hoursOf(holiday ? minutes : 0),
        note,
        shift: shiftNo,
      },
    })
  }
  result.sort(
    (a, b) =>
      a.e.date.localeCompare(b.e.date) || (a.e.startTime ?? '').localeCompare(b.e.startTime ?? ''),
  )
  for (let k = 1; k < result.length; k++) {
    const prev = result[k - 1].e
    const cur = result[k]
    if (prev.date !== cur.e.date) continue
    // 終日の休暇の日は他の行を入れられない。休暇は一日 1 つ
    if (
      isFullDayLeave(prev.category) ||
      isFullDayLeave(cur.e.category) ||
      (isLeave(prev.category) && isLeave(cur.e.category))
    )
      return mockError(request, MESSAGES.worktimeLeaveConflict, 400, field(cur.i, 'category'))
    // 作業は一日 1 行（休暇は前に並ぶので、作業同士は隣り合う）
    if (!isLeave(prev.category))
      return mockError(request, MESSAGES.worktimeOneWorkPerDay, 400, field(cur.i, 'date'))
  }
  // 年休の残日数（他の月の入力済みの年休を含めて足りること）
  const short = leaveShortage(
    employee,
    month,
    result
      .filter((x) => x.e.category === 'paid_leave' || x.e.category === 'half_paid_leave')
      .map((x) => ({ index: x.i, date: x.e.date, category: x.e.category })),
  )
  if (short >= 0)
    return mockError(request, MESSAGES.leaveInsufficient, 400, field(short, 'category'))
  return result.map((x) => x.e)
}

function newMonth(employeeId: string, month: string): MockWorkMonth {
  const m: MockWorkMonth = {
    id: `wm-new-${db.nextId++}`,
    employeeId,
    month,
    approved: false,
    entries: [],
    files: [],
    totalHours: '0.00',
    overtimeHours: '0.00',
    holidayHours: '0.00',
    leaveDays: '0.0',
    shifts: DEFAULT_SHIFTS,
    version: 0,
    approvedAt: null,
    approvedByName: null,
    updatedAt: null,
    updatedByName: null,
  }
  db.workMonths.push(m)
  return m
}

/** 申請一覧の概要：社員コード 氏名 対象月 合計時間（后台 WorkTimeService.summary） */
function summary(m: MockWorkMonth) {
  const e = db.employees.find((x) => x.id === m.employeeId)
  return `${e?.code ?? ''} ${e?.name ?? ''} ${m.month} ${Number(m.totalHours)}h`
}

/** 申請・再申請の検査：申請時の版本号で、承認済みでないこと */
function submittable(request: Request, m: MockWorkMonth, version: number | null | undefined) {
  const conflict = checkVersion(request, m, { version: version ?? 0 })
  if (conflict) return conflict
  if (m.approved) return mockError(request, MESSAGES.worktimeApproved, 409)
  return null
}

/** 承認されたとき（db.ts の approvalTypes から）：申請後に作業表が変更されていたら承認しない */
export function approveWorkMonth(p: WorkMonthPayload, request: Request) {
  const m = db.workMonths.find((x) => x.id === p.workMonthId)
  if (!m || m.version !== p.version || m.approved)
    return mockError(request, MESSAGES.approvalTargetChanged, 409)
  Object.assign(m, {
    approved: true,
    approvedAt: new Date().toISOString(),
    approvedByName: system.currentUser(request)?.name ?? null,
    version: m.version + 1,
  })
}

const employeeOf = (id: unknown) => db.employees.find((e) => e.id === id)

/** 一覧のプロジェクト別の時間（受注作業は受注のプロジェクト）。時間の多い順（后台 WorkTimeService.projectHours） */
function projectHoursOf(
  entries: { orderLineId?: string | null; projectId?: string | null; hours: string }[],
) {
  const minutes = new Map<string, number>()
  for (const x of entries) {
    const order = x.orderLineId
      ? db.orders.find((o) => o.lines.some((l) => l.id === x.orderLineId))
      : undefined
    const projectId = x.projectId || order?.projectId
    if (!projectId) continue
    minutes.set(projectId, (minutes.get(projectId) ?? 0) + Math.round(Number(x.hours) * 60))
  }
  return [...minutes]
    .map(([id, m]) => ({ project: db.projects.find((p) => p.id === id), m }))
    .filter((x) => !!x.project)
    .sort((a, b) => b.m - a.m || a.project!.number.localeCompare(b.project!.number))
    .map(({ project, m }) => ({
      id: project!.id,
      number: project!.number,
      name: project!.name,
      hours: (m / 60).toFixed(2),
    }))
}

export const worktimeHandlers = [
  // 受注の作業実績（与后台 WorkActuals.ofOrder 一致）：月 × 明細 × 要員、承認済みかどうか別、新しい月から
  http.get(`${API}/work-months/order-actuals`, ({ request }) => {
    const denied = system.authorize(request, 'order:view')
    if (denied) return denied
    if (!can(request, 'worktime:view') && !can(request, 'worktime:approve'))
      return forbidden(request)
    const orderId = new URL(request.url).searchParams.get('orderId')
    const lineIds = new Set(db.orders.find((o) => o.id === orderId)?.lines.map((l) => l.id) ?? [])
    const rows = new Map<string, OrderWorkActual & { minutes: number }>()
    for (const m of db.workMonths) {
      const e = employeeOf(m.employeeId)!
      for (const x of m.entries) {
        if (!x.orderLineId || !lineIds.has(x.orderLineId)) continue
        if (!x.startTime || !x.endTime) continue
        const key = `${m.month}|${x.orderLineId}|${m.employeeId}`
        const row = rows.get(key) ?? {
          month: m.month,
          orderLineId: x.orderLineId,
          employeeId: e.id,
          employeeCode: e.code,
          employeeName: e.name,
          approved: m.approved,
          hours: '0.00',
          minutes: 0,
        }
        row.minutes += toMinutes(x.endTime) - toMinutes(x.startTime) - x.breakMinutes
        rows.set(key, row)
      }
    }
    return HttpResponse.json(
      [...rows.values()]
        .sort(
          (a, b) => b.month.localeCompare(a.month) || a.employeeCode.localeCompare(b.employeeCode),
        )
        .map(({ minutes, ...r }) => ({ ...r, hours: hoursOf(minutes) })),
    )
  }),
  http.get(`${API}/work-months`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    if (!can(request, 'worktime:view') && !can(request, 'worktime:approve'))
      return forbidden(request)
    const params = new URL(request.url).searchParams
    const month = monthParam(request)
    if (!month) return mockError(request, MESSAGES.badRequest, 400, 'month')
    const status = params.get('status') || null
    if (status && !(WORK_MONTH_STATES as readonly string[]).includes(status))
      return mockError(request, MESSAGES.badRequest, 400)
    const deptId = params.get('deptId')
    const depts = deptId ? selfAndDescendants(deptId) : null
    const kw = params.get('keyword')?.trim().toLowerCase()
    const page = Math.max(Number(params.get('page')) || 1, 1)
    const pageSize = Math.min(Math.max(Number(params.get('pageSize')) || 10, 1), 100)
    const rows: WorkMonthRow[] = db.employees
      .filter((e) => e.hireDate <= monthEnd(month))
      .filter((e) => !e.retireDate || e.retireDate >= `${month}-01`)
      .filter((e) => !depts || (!!e.deptId && depts.has(e.deptId)))
      .filter((e) => !kw || [e.code, e.name, e.nameKana].some((v) => v.toLowerCase().includes(kw)))
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((e) => {
        const m = findMonth(e.id, month)
        return {
          employeeId: e.id,
          employeeCode: e.code,
          employeeName: e.name,
          employeeType: e.type,
          deptName: db.depts.find((d) => d.id === e.deptId)?.name ?? null,
          monthId: m?.id ?? null,
          totalHours: m?.totalHours ?? '0.00',
          ...utilizationOf(m?.entries ?? []),
          days: new Set(m?.entries.filter((x) => !isLeave(x.category)).map((x) => x.date)).size,
          overtimeHours: m?.overtimeHours ?? '0.00',
          holidayHours: m?.holidayHours ?? '0.00',
          leaveDays: m?.leaveDays ?? '0.0',
          projects: projectHoursOf(m?.entries ?? []),
          status: stateOf(m),
        }
      })
      .filter((r) => !status || r.status === status)
    const from = (page - 1) * pageSize
    return HttpResponse.json({
      list: rows.slice(from, from + pageSize),
      total: rows.length,
      page,
      pageSize,
    })
  }),
  http.get(`${API}/work-months/mine`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const me = system.currentUser(request)
    const employee = db.employees.find((e) => e.userId === me?.id)
    if (!employee) return mockError(request, MESSAGES.myEmployeeNotFound, 404)
    const month = monthParam(request)
    if (!month) return mockError(request, MESSAGES.badRequest, 400, 'month')
    return HttpResponse.json(present(request, employee, month))
  }),
  http.get(`${API}/work-months/employees/:employeeId`, ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const employee = employeeOf(params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    if (!canView(request, employee)) return forbidden(request)
    const month = monthParam(request)
    if (!month) return mockError(request, MESSAGES.badRequest, 400, 'month')
    return HttpResponse.json(present(request, employee, month))
  }),
  // 作業報告書 PDF（レイアウトは後台で生成。mock は内容の要約だけ）
  http.get(`${API}/work-months/:id/report`, ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const m = db.workMonths.find((x) => x.id === params.id)
    if (!m) return mockError(request, MESSAGES.worktimeNotFound, 404)
    const employee = employeeOf(m.employeeId)!
    if (!canView(request, employee)) return forbidden(request)
    const lineId = new URL(request.url).searchParams.get('orderLineId')
    if (lineId && !db.orders.some((o) => o.lines.some((l) => l.id === lineId)))
      return mockError(request, MESSAGES.worktimeReportLine, 400, 'orderLineId')
    const entries = m.entries.filter((e) => !lineId || e.orderLineId === lineId)
    const pdf = mockInvoicePdf([
      m.approved ? 'WORK REPORT' : 'WORK REPORT (NOT APPROVED)',
      `${m.month} ${employee.code}`,
      `${entries.length} entries, ${totalOf(entries)} h`,
      'Mock PDF: the real layout is generated by the backend.',
    ])
    return new HttpResponse(pdf, { headers: { 'Content-Type': 'application/pdf' } })
  }),
  http.get(`${API}/work-months/:id`, ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const m = db.workMonths.find((x) => x.id === params.id)
    if (!m) return mockError(request, MESSAGES.worktimeNotFound, 404)
    const employee = employeeOf(m.employeeId)!
    if (!canView(request, employee)) return forbidden(request)
    return HttpResponse.json(present(request, employee, m.month))
  }),
  // 保存（明細を丸ごと入れ替え）：本人または代理入力、未提出か差し戻しのときだけ
  http.put(`${API}/work-months/employees/:employeeId`, async ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const employee = employeeOf(params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    if (!canEdit(request, employee)) return forbidden(request)
    const month = monthParam(request)
    if (!month) return mockError(request, MESSAGES.badRequest, 400, 'month')
    const body = (await request.json()) as WorkMonthFormValues
    const existing = findMonth(employee.id, month)
    if (existing) {
      // 承認中・承認済みは版本号より先に知らせる
      const state = stateOf(existing)
      if (state === 'approved') return mockError(request, MESSAGES.worktimeApproved, 409)
      if (state === 'pending') return mockError(request, MESSAGES.worktimePending, 409)
      const conflict = checkVersion(request, existing, body)
      if (conflict) return conflict
    } else {
      const conflict = checkVersion(request, { version: 0 }, body)
      if (conflict) return conflict
    }
    const standard = standardOf(request, employee.id, month, body)
    if (standard instanceof Response) return standard
    const entries = entriesOf(request, employee, month, body, standard)
    if (entries instanceof Response) return entries
    // 添付：新しく指定したファイルはアップロード済みであること（与后台一致）
    const known = new Set(existing?.files.map((f) => f.id) ?? [])
    const ids = [...new Set(body.files ?? [])]
    if (ids.some((id) => !known.has(id) && !system.state.files.has(id)))
      return mockError(request, MESSAGES.fileNotFound, 400, 'files')
    const files = ids
      .map((id) => existing?.files.find((f) => f.id === id) ?? system.state.files.get(id)?.info)
      .filter((f) => !!f)
    const m = existing ?? newMonth(employee.id, month)
    Object.assign(m, {
      entries,
      files,
      ...standard,
      ...totalsOf(entries),
      version: existing ? m.version + 1 : 0,
      ...system.touched(request),
    })
    return HttpResponse.json(present(request, employee, month))
  }),
  // 提出（承認申請）。作業がひとつもない作業表は提出できない
  http.post(`${API}/work-months/employees/:employeeId/approval`, async ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const employee = employeeOf(params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    if (!canEdit(request, employee)) return forbidden(request)
    const month = monthParam(request)
    if (!month) return mockError(request, MESSAGES.badRequest, 400, 'month')
    const { version } = (await request.json()) as { version: number | null }
    const m = findMonth(employee.id, month)
    if (!m) {
      const conflict = checkVersion(request, { version: 0 }, { version })
      if (conflict) return conflict
      return mockError(request, MESSAGES.worktimeEmpty, 400)
    }
    const error = submittable(request, m, version)
    if (error) return error
    if (!m.entries.length) return mockError(request, MESSAGES.worktimeEmpty, 400)
    const payload: WorkMonthPayload = { workMonthId: m.id, version: m.version }
    return system.submitApproval(request, WORKTIME_APPROVAL_TYPE, {
      summary: summary(m),
      payload: { ...payload },
      subjectKey: subject(m.id),
    })
  }),
  // 差し戻し後の再申請：修正後の最新の作業表で申請し直す（申請した人だけ）
  http.put(`${API}/work-months/approvals/:approvalId`, async ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const { version } = (await request.json()) as { version: number }
    const current = system.approvalPayload(String(params.approvalId)) as
      WorkMonthPayload | undefined
    const m = current && db.workMonths.find((x) => x.id === current.workMonthId)
    if (!m) return mockError(request, MESSAGES.worktimeNotFound, 404)
    if (!canEdit(request, employeeOf(m.employeeId)!)) return forbidden(request)
    if (m.approved) return mockError(request, MESSAGES.worktimeApproved, 409)
    if (!m.entries.length) return mockError(request, MESSAGES.worktimeEmpty, 400)
    return system.resubmitApproval(request, String(params.approvalId), version, {
      summary: summary(m),
      payload: { workMonthId: m.id, version: m.version },
    })
  }),
  // 未提出者（差し戻しを含む）に通知。在籍・アカウントあり、操作者本人を除く
  http.post(`${API}/work-months/remind`, async ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    if (!can(request, 'worktime:view') && !can(request, 'worktime:approve'))
      return forbidden(request)
    await delay(200)
    const body = (await request.json()) as {
      month?: string
      deptId?: string | null
      employeeIds?: string[] | null
    }
    const month = body.month ?? ''
    if (!month) return mockError(request, MESSAGES.required, 400, 'month')
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return mockError(request, MESSAGES.badRequest, 400)
    const depts = body.deptId ? selfAndDescendants(body.deptId) : null
    const ids = body.employeeIds?.length ? new Set(body.employeeIds) : null
    const me = system.currentUser(request)?.id
    const userIds = db.employees
      .filter((e) => e.hireDate <= monthEnd(month))
      .filter((e) => !e.retireDate || e.retireDate >= `${month}-01`)
      .filter((e) => !depts || (!!e.deptId && depts.has(e.deptId)))
      .filter((e) => !ids || ids.has(e.id))
      .filter((e) => ['open', 'returned'].includes(stateOf(findMonth(e.id, month))))
      .map((e) => e.userId)
      .filter((id): id is string => !!id && id !== me)
    if (userIds.length > 0)
      system.notify(request, userIds, {
        type: 'worktime.unsubmitted',
        title: {
          'zh-CN': `${month} 的作业时间还没有提交，请录入并提交`,
          ja: `${month} の作業時間がまだ提出されていません。入力して提出してください`,
          en: `Your work hours for ${month} have not been submitted yet. Please enter and submit them`,
        },
        link: `/worktime?month=${month}`,
      })
    return HttpResponse.json({ count: userIds.length })
  }),
  // 承認済みを差し戻す（承認者）。本人に理由を通知する
  http.post(`${API}/work-months/:id/reopen`, async ({ params, request }) => {
    const denied = system.authorize(request, 'worktime:approve')
    if (denied) return denied
    await delay(200)
    const m = db.workMonths.find((x) => x.id === params.id)
    if (!m) return mockError(request, MESSAGES.worktimeNotFound, 404)
    const body = (await request.json()) as { version: number; reason?: string }
    const conflict = checkVersion(request, m, body)
    if (conflict) return conflict
    if (!m.approved) return mockError(request, MESSAGES.worktimeNotApproved, 409)
    const reason = body.reason?.trim() ?? ''
    if (!reason) return mockError(request, MESSAGES.required, 400, 'reason')
    Object.assign(m, {
      approved: false,
      approvedAt: null,
      approvedByName: null,
      version: m.version + 1,
    })
    const employee = employeeOf(m.employeeId)!
    if (employee.userId)
      system.notify(request, [employee.userId], {
        type: 'worktime.reopened',
        title: {
          'zh-CN': `${m.month} 的作业时间被退回修改：${reason}`,
          ja: `${m.month} の作業時間が差し戻されました：${reason}`,
          en: `Your work hours for ${m.month} were returned for correction: ${reason}`,
        },
        link: `/worktime?month=${m.month}`,
      })
    return HttpResponse.json(present(request, employee, m.month))
  }),
]

/** 部署自身及所有下位部署 */
export function selfAndDescendants(id: string) {
  const ids = new Set([id])
  let changed = true
  while (changed) {
    changed = false
    for (const d of db.depts) {
      if (d.parentId && ids.has(d.parentId) && !ids.has(d.id)) {
        ids.add(d.id)
        changed = true
      }
    }
  }
  return ids
}
