import { delay, http, HttpResponse } from 'msw'
import { checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, system, today } from '@/mocks/db'
import { MESSAGES } from '@/mocks/messages'
import {
  allocate,
  MOCK_CAO_CSV,
  parseHolidayCsv,
  YEAR_END_DAYS,
  ensureAutoGrants,
  leaveEligible,
  nextAutoGrant,
  type LeaveUse,
  type MockLeaveGrant,
} from '@/mocks/attendance-data'
import { paidLeaveDaysOf } from '@/mocks/worktime-data'
import { selfAndDescendants } from '@/mocks/worktime-handlers'
import type { Holiday, HolidayFormValues } from '@/types/calendar'
import type { Employee } from '@/types/employee'
import type { LeaveBalance, LeaveDetail, LeaveGrantValues, LeaveRow } from '@/types/leave'
import type { WorkCategory } from '@/types/worktime'

const API = '*/api'
const can = (request: Request, permission: string) => system.authorize(request, permission) === null

// ---------------------------------------------------------------- 年休の計算（与后台 LeaveService 一致）

interface Usage {
  date: string
  category: WorkCategory
  days: number
  approved: boolean
  month: string
}

/** 作業表に入っている年休・半休（日付順） */
function usagesOf(employeeId: string): Usage[] {
  return db.workMonths
    .filter((m) => m.employeeId === employeeId)
    .flatMap((m) =>
      m.entries
        .filter((e) => paidLeaveDaysOf(e.category) > 0)
        .map((e) => ({
          date: e.date,
          category: e.category,
          days: paidLeaveDaysOf(e.category),
          approved: m.approved,
          month: m.month,
        })),
    )
    .sort((a, b) => a.date.localeCompare(b.date))
}

const grantsOf = (employeeId: string) =>
  db.leaveGrants
    .filter((g) => g.employeeId === employeeId)
    .sort((a, b) => a.grantDate.localeCompare(b.grantDate))

const ensure = (e: Employee) => ensureAutoGrants(db.leaveGrants, e, today(), () => db.nextId++)

const approvedUses = (uses: Usage[]): LeaveUse[] =>
  uses.filter((u) => u.approved).map((u) => ({ date: u.date, days: u.days }))

function balanceOf(grants: MockLeaveGrant[], uses: Usage[], now = today()): LeaveBalance {
  const { used } = allocate(grants, approvedUses(uses))
  const valid = grants.filter((g) => g.grantDate <= now && now < g.expireDate)
  const granted = valid.reduce((s, g) => s + Number(g.days), 0)
  const usedDays = valid.reduce((s, g) => s + (used.get(g.id) ?? 0), 0)
  const pending = uses.filter((u) => !u.approved).reduce((s, u) => s + u.days, 0)
  return {
    granted: granted.toFixed(1),
    used: usedDays.toFixed(1),
    remaining: (granted - usedDays).toFixed(1),
    pending: pending.toFixed(1),
  }
}

/** 作業表に出す残日数（対象外は null）。月末時点：末日に有効な付与から末日までの取得を引く（后台 LeaveService.balance と同じ） */
export function paidLeaveBalance(e: Employee, month: string) {
  if (!leaveEligible(e)) return null
  ensure(e)
  const [y, m] = month.split('-').map(Number)
  const asOf = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
  const b = balanceOf(
    grantsOf(e.id),
    usagesOf(e.id).filter((u) => u.date <= asOf),
    asOf,
  )
  return { remaining: b.remaining, pending: b.pending }
}

/** 作業表を保存するときの検査：足りない最初の明細の位置（足りれば -1） */
export function leaveShortage(
  e: Employee,
  month: string,
  uses: { index: number; date: string; category: WorkCategory }[],
) {
  if (!uses.length) return -1
  ensure(e)
  const all: LeaveUse[] = usagesOf(e.id)
    .filter((u) => u.month !== month)
    .map((u) => ({ date: u.date, days: u.days }))
  for (const u of uses) all.push({ date: u.date, days: paidLeaveDaysOf(u.category), key: u.index })
  const keys = allocate(grantsOf(e.id), all)
    .shortages.map((u) => u.key)
    .filter((k): k is number => k !== undefined)
  return keys.length ? Math.min(...keys) : -1
}

const next = (e: Employee) => {
  const n = nextAutoGrant(e.hireDate, today())
  return e.retireDate && n.date > e.retireDate ? null : n
}

function detail(request: Request, e: Employee): LeaveDetail {
  const eligible = leaveEligible(e)
  if (eligible) ensure(e)
  const grants = grantsOf(e.id)
  const uses = usagesOf(e.id)
  const { used } = allocate(grants, approvedUses(uses))
  const n = eligible ? next(e) : null
  return {
    employeeId: e.id,
    employeeCode: e.code,
    employeeName: e.name,
    hireDate: e.hireDate,
    eligible,
    balance: balanceOf(grants, uses),
    nextGrantDate: n?.date ?? null,
    nextGrantDays: n ? n.days.toFixed(1) : null,
    grants: [...grants].reverse().map(({ employeeId: _e, ...g }) => {
      const u = used.get(g.id) ?? 0
      return {
        ...g,
        usedDays: u.toFixed(1),
        remainingDays: (Number(g.days) - u).toFixed(1),
        expired: g.expireDate <= today(),
      }
    }),
    usages: [...uses].reverse().map((u) => ({ ...u, days: u.days.toFixed(1) })),
    editable: can(request, 'leave:edit'),
  }
}

/** 付与を減らした結果、入力済みの年休（未承認を含む）が足りなくなるか */
const uncovered = (employeeId: string) =>
  allocate(
    grantsOf(employeeId),
    usagesOf(employeeId).map((u) => ({ date: u.date, days: u.days })),
  ).shortages.length > 0

const addYears = (date: string, years: number) =>
  `${Number(date.slice(0, 4)) + years}${date.slice(4)}`.replace(/-02-29$/, '-02-28')

function checkGrant(request: Request, r: LeaveGrantValues) {
  const days = Number(r.days)
  if (!r.grantDate) return mockError(request, MESSAGES.required, 400, 'grantDate')
  if (!(days >= 0.5 && days <= 40)) return mockError(request, MESSAGES.badRequest, 400, 'days')
  if (!Number.isInteger(days * 2)) return mockError(request, MESSAGES.leaveHalfDay, 400, 'days')
  return null
}

const employeeOf = (id: unknown) => db.employees.find((e) => e.id === id)

/** 今年以降の祝日（と年末年始）を登録する。登録済み・削除済みの日付は登録しない */
function importHolidays(request: Request, csv: string, yearEnd: boolean) {
  const parsed = parseHolidayCsv(csv)
  if (!(parsed instanceof Map)) {
    const m = MESSAGES.holidayCsvInvalid
    const fill = (v: string) => v.replace('{0}', String(parsed.line))
    return mockError(request, { 'zh-CN': fill(m['zh-CN']), ja: fill(m.ja), en: fill(m.en) }, 400)
  }
  const from = `${today().slice(0, 4)}-01-01`
  const dates = [...parsed.keys()].sort()
  const last = dates[dates.length - 1]
  const candidates = new Map([...parsed].filter(([d]) => d >= from))
  if (yearEnd)
    for (let y = Number(from.slice(0, 4)); y <= Number(last.slice(0, 4)); y++)
      for (const md of YEAR_END_DAYS)
        if (!candidates.has(`${y}-${md}`)) candidates.set(`${y}-${md}`, '年末年始休暇')
  let added = 0
  for (const [date, name] of [...candidates].sort(([a], [b]) => a.localeCompare(b))) {
    if (db.holidays.some((h) => h.date === date) || db.deletedHolidayDates.has(date)) continue
    const { updatedAt, updatedByName } = system.touched(request)
    db.holidays.push({
      id: `hd-new-${db.nextId++}`,
      date,
      name,
      version: 0,
      updatedAt: updatedAt ?? new Date().toISOString(),
      updatedByName: updatedByName ?? null,
    })
    added++
  }
  return HttpResponse.json({ added, skipped: candidates.size - added, lastDate: last })
}

export const attendanceHandlers = [
  // ---------------------------------------------------------------- 会社カレンダー
  http.get(`${API}/holidays`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const year =
      Number(new URL(request.url).searchParams.get('year')) || Number(today().slice(0, 4))
    if (year < 1900 || year > 2200) return mockError(request, MESSAGES.badRequest, 400, 'year')
    return HttpResponse.json(
      db.holidays
        .filter((h) => h.date.startsWith(`${year}-`))
        .sort((a, b) => a.date.localeCompare(b.date)),
    )
  }),
  http.post(`${API}/holidays`, async ({ request }) => {
    const denied = system.authorize(request, 'calendar:edit')
    if (denied) return denied
    await delay(150)
    const body = (await request.json()) as HolidayFormValues
    if (db.holidays.some((h) => h.date === body.date))
      return mockError(request, MESSAGES.holidayExists, 409, 'date')
    const { updatedAt, updatedByName } = system.touched(request)
    const holiday: Holiday = {
      id: `hd-new-${db.nextId++}`,
      date: body.date,
      name: body.name.trim(),
      version: 0,
      updatedAt: updatedAt ?? new Date().toISOString(),
      updatedByName: updatedByName ?? null,
    }
    db.holidays.push(holiday)
    return HttpResponse.json(holiday, { status: 201 })
  }),
  http.put(`${API}/holidays/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'calendar:edit')
    if (denied) return denied
    await delay(150)
    const h = db.holidays.find((x) => x.id === params.id)
    if (!h) return mockError(request, MESSAGES.holidayNotFound, 404)
    const body = (await request.json()) as HolidayFormValues
    const conflict = checkVersion(request, h, body)
    if (conflict) return conflict
    if (db.holidays.some((x) => x.id !== h.id && x.date === body.date))
      return mockError(request, MESSAGES.holidayExists, 409, 'date')
    const { updatedAt, updatedByName } = system.touched(request)
    Object.assign(h, {
      date: body.date,
      name: body.name.trim(),
      version: h.version + 1,
      updatedAt: updatedAt ?? h.updatedAt,
      updatedByName: updatedByName ?? null,
    })
    return HttpResponse.json(h)
  }),
  http.delete(`${API}/holidays/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'calendar:edit')
    if (denied) return denied
    const h = db.holidays.find((x) => x.id === params.id)
    if (!h) return mockError(request, MESSAGES.holidayNotFound, 404)
    const conflict = checkVersion(request, h, versionParam(request))
    if (conflict) return conflict
    db.holidays.splice(db.holidays.indexOf(h), 1)
    db.deletedHolidayDates.add(h.date)
    return new HttpResponse(null, { status: 204 })
  }),

  // 祝日の取り込み（mock は内蔵の CSV。与后台 HolidayImportService 一致）
  http.post(`${API}/holidays/import`, async ({ request }) => {
    const denied = system.authorize(request, 'calendar:edit')
    if (denied) return denied
    await delay(300)
    const { yearEnd } = (await request.json()) as { yearEnd: boolean }
    return importHolidays(request, MOCK_CAO_CSV, yearEnd)
  }),
  http.post(`${API}/holidays/import/file`, async ({ request }) => {
    const denied = system.authorize(request, 'calendar:edit')
    if (denied) return denied
    await delay(300)
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) return mockError(request, MESSAGES.required, 400, 'file')
    if (file.size > 1024 * 1024) return mockError(request, MESSAGES.holidayCsvTooLarge, 400, 'file')
    const bytes = await file.arrayBuffer()
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      text = new TextDecoder('shift_jis').decode(bytes)
    }
    return importHolidays(request, text, form.get('yearEnd') !== 'false')
  }),

  // ---------------------------------------------------------------- 年休
  http.get(`${API}/leaves`, ({ request }) => {
    const denied = system.authorize(request, 'leave:view')
    if (denied) return denied
    const params = new URL(request.url).searchParams
    const deptId = params.get('deptId')
    const depts = deptId ? selfAndDescendants(deptId) : null
    const kw = params.get('keyword')?.trim().toLowerCase()
    const page = Math.max(Number(params.get('page')) || 1, 1)
    const pageSize = Math.min(Math.max(Number(params.get('pageSize')) || 10, 1), 100)
    const now = today()
    const all = db.employees
      .filter(leaveEligible)
      .filter((e) => e.hireDate <= now && (!e.retireDate || e.retireDate >= now))
      .filter((e) => !depts || (!!e.deptId && depts.has(e.deptId)))
      .filter((e) => !kw || [e.code, e.name, e.nameKana].some((v) => v.toLowerCase().includes(kw)))
      .sort((a, b) => a.code.localeCompare(b.code))
    const from = (page - 1) * pageSize
    const list: LeaveRow[] = all.slice(from, from + pageSize).map((e) => {
      ensure(e)
      const n = next(e)
      return {
        employeeId: e.id,
        employeeCode: e.code,
        employeeName: e.name,
        employeeType: e.type,
        deptName: db.depts.find((d) => d.id === e.deptId)?.name ?? null,
        hireDate: e.hireDate,
        balance: balanceOf(grantsOf(e.id), usagesOf(e.id)),
        nextGrantDate: n?.date ?? null,
        nextGrantDays: n ? n.days.toFixed(1) : null,
      }
    })
    return HttpResponse.json({ list, total: all.length, page, pageSize })
  }),
  http.get(`${API}/leaves/me`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const me = system.currentUser(request)
    const e = db.employees.find((x) => x.userId === me?.id)
    if (!e) return mockError(request, MESSAGES.myEmployeeNotFound, 404)
    return HttpResponse.json(detail(request, e))
  }),
  http.get(`${API}/leaves/:employeeId`, ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const e = employeeOf(params.employeeId)
    if (!e) return mockError(request, MESSAGES.employeeNotFound, 404)
    const self = !!e.userId && e.userId === system.currentUser(request)?.id
    if (!self && !can(request, 'leave:view')) return mockError(request, 'forbidden', 403)
    return HttpResponse.json(detail(request, e))
  }),
  http.post(`${API}/leaves/:employeeId/grants`, async ({ params, request }) => {
    const denied = system.authorize(request, 'leave:edit')
    if (denied) return denied
    await delay(150)
    const e = employeeOf(params.employeeId)
    if (!e) return mockError(request, MESSAGES.employeeNotFound, 404)
    if (!leaveEligible(e)) return mockError(request, MESSAGES.leaveNotEligible, 400)
    const body = (await request.json()) as LeaveGrantValues
    const error = checkGrant(request, body)
    if (error) return error
    const days = Number(body.days)
    db.leaveGrants.push({
      id: `lg-${db.nextId++}`,
      employeeId: e.id,
      grantDate: body.grantDate,
      expireDate: addYears(body.grantDate, 2),
      days: days.toFixed(1),
      usedDays: '0.0',
      remainingDays: days.toFixed(1),
      kind: 'manual',
      note: body.note?.trim() || null,
      expired: false,
      version: 0,
    })
    return HttpResponse.json(detail(request, e), { status: 201 })
  }),
  http.put(`${API}/leaves/grants/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'leave:edit')
    if (denied) return denied
    await delay(150)
    const g = db.leaveGrants.find((x) => x.id === params.id)
    if (!g) return mockError(request, MESSAGES.leaveGrantNotFound, 404)
    const body = (await request.json()) as LeaveGrantValues
    const conflict = checkVersion(request, g, body)
    if (conflict) return conflict
    const error = checkGrant(request, body)
    if (error) return error
    const before = { ...g }
    // 自動付与は付与日を変えない
    const grantDate = g.kind === 'auto' ? g.grantDate : body.grantDate
    Object.assign(g, {
      grantDate,
      expireDate: addYears(grantDate, 2),
      days: Number(body.days).toFixed(1),
      note: body.note?.trim() || null,
    })
    if (uncovered(g.employeeId)) {
      Object.assign(g, before)
      return mockError(request, MESSAGES.leaveGrantInUse, 409, 'days')
    }
    g.version++
    return HttpResponse.json(detail(request, employeeOf(g.employeeId)!))
  }),
  http.delete(`${API}/leaves/grants/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'leave:edit')
    if (denied) return denied
    const g = db.leaveGrants.find((x) => x.id === params.id)
    if (!g) return mockError(request, MESSAGES.leaveGrantNotFound, 404)
    const conflict = checkVersion(request, g, versionParam(request))
    if (conflict) return conflict
    if (g.kind === 'auto') return mockError(request, MESSAGES.leaveGrantAuto, 409)
    const index = db.leaveGrants.indexOf(g)
    db.leaveGrants.splice(index, 1)
    if (uncovered(g.employeeId)) {
      db.leaveGrants.splice(index, 0, g)
      return mockError(request, MESSAGES.leaveGrantInUse, 409, 'days')
    }
    return HttpResponse.json(detail(request, employeeOf(g.employeeId)!))
  }),
]
