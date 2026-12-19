import { delay, http, HttpResponse } from 'msw'
import type { FileInfo } from '@sorark/raku/core'
import { checkVersion, mockError } from '@sorark/raku/mocks'
import { leaveEligible } from '@/mocks/attendance-data'
import { mockInvoicePdf } from '@/mocks/invoice-pdf'
import { db, system, today } from '@/mocks/db'
import { MESSAGES } from '@/mocks/messages'
import { selfAndDescendants } from '@/mocks/worktime-handlers'
import type { Employee } from '@/types/employee'
import {
  YEAR_END_AMOUNT_FIELDS,
  YEAR_END_APPROVAL_TYPE,
  YEAR_END_STATES,
  type YearEnd,
  type YearEndDependent,
  type YearEndFormValues,
  type YearEndPayload,
  type YearEndRow,
  type YearEndState,
} from '@/types/year-end'

const API = '*/api'

type Amounts = Record<(typeof YEAR_END_AMOUNT_FIELDS)[number], string>

/** 年末調整の申告（社員 × 年） */
export type MockYearEnd = Amounts & {
  id: string
  employeeId: string
  year: number
  confirmed: boolean
  selfDisability: YearEnd['selfDisability']
  widow: YearEnd['widow']
  workingStudent: boolean
  prevCompany: string | null
  note: string | null
  dependents: YearEndDependent[]
  files: FileInfo[]
  version: number
  confirmedAt: string | null
  confirmedByName: string | null
  updatedAt: string | null
  updatedByName: string | null
}

const can = (request: Request, permission: string) => system.authorize(request, permission) === null
const isSelf = (request: Request, e: Employee) =>
  !!e.userId && e.userId === system.currentUser(request)?.id
const canView = (request: Request, e: Employee) =>
  isSelf(request, e) || can(request, 'payroll:view')
const canEdit = (request: Request, e: Employee) =>
  isSelf(request, e) || can(request, 'payroll:edit')
const forbidden = (request: Request) => mockError(request, 'forbidden', 403)

const subject = (id: string) => `yearend:${id}`
const find = (employeeId: string, year: number) =>
  db.yearEnds.find((y) => y.employeeId === employeeId && y.year === year)
const employeeOf = (id: unknown) => db.employees.find((e) => e.id === id)

/** 対象年（省略時は今年）。範囲外は null */
const yearParam = (request: Request) => {
  const value = new URL(request.url).searchParams.get('year')
  if (!value) return Number(today().slice(0, 4))
  const y = Number(value)
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : null
}

/** 状態：確定 / 承認中 / 差し戻し / 未提出（与后台 YearEndService.state 一致） */
function stateOf(y: MockYearEnd | undefined): YearEndState {
  if (y?.confirmed) return 'confirmed'
  const a = y && system.activeApproval(YEAR_END_APPROVAL_TYPE, subject(y.id))
  if (!a) return 'open'
  return a.status === 'returned' ? 'returned' : 'pending'
}

/** 支給日がその年の給与明細（与后台 WithholdingSlipService 一致） */
const paidIn = (employeeId: string, year: number) =>
  db.payslips
    .filter((p) => p.employeeId === employeeId)
    .map((p) => db.payrollRuns.find((r) => r.id === p.runId))
    .filter((r) => r !== undefined && r.payDate.startsWith(`${year}-`))

/** 源泉徴収票を出せるか：給与明細があり、人事でなければ給与計算がすべて確定 */
const slipAvailable = (request: Request, employeeId: string, year: number) => {
  const runs = paidIn(employeeId, year)
  return (
    runs.length > 0 &&
    (can(request, 'payroll:view') || runs.every((r) => r!.status === 'confirmed'))
  )
}

/** mock の源泉徴収票：様式は后台 WithholdingSlipPdfRenderer が描く（ここは流れだけ） */
const slipPdf = (lines: string[]) =>
  new HttpResponse(mockInvoicePdf(lines), { headers: { 'Content-Type': 'application/pdf' } })

const ZERO = Object.fromEntries(YEAR_END_AMOUNT_FIELDS.map((k) => [k, '0'])) as Amounts

function present(request: Request, e: Employee, year: number): YearEnd {
  const y = find(e.id, year)
  const state = stateOf(y)
  const approval = y && system.activeApproval(YEAR_END_APPROVAL_TYPE, subject(y.id))
  // まだ申告がなければ前年の配偶者・扶養親族を引き継ぐ
  const previous = y ? [] : (find(e.id, year - 1)?.dependents ?? [])
  return {
    id: y?.id ?? null,
    version: y?.version ?? 0,
    employeeId: e.id,
    employeeCode: e.code,
    employeeName: e.name,
    year,
    status: state,
    approval: approval ? { id: approval.id, status: state, version: approval.version } : null,
    editable: canEdit(request, e) && (state === 'open' || state === 'returned'),
    reopenable: state === 'confirmed' && can(request, 'payroll:edit'),
    currency: 'JPY',
    selfDisability: y?.selfDisability ?? 'none',
    widow: y?.widow ?? 'none',
    workingStudent: y?.workingStudent ?? false,
    ...ZERO,
    ...(y ? Object.fromEntries(YEAR_END_AMOUNT_FIELDS.map((k) => [k, y[k]])) : {}),
    prevCompany: y?.prevCompany ?? null,
    note: y?.note ?? null,
    dependents: y ? y.dependents : previous,
    previousCopied: !y && previous.length > 0,
    files: y?.files ?? [],
    confirmedAt: y?.confirmedAt ?? null,
    confirmedByName: y?.confirmedByName ?? null,
    updatedAt: y?.updatedAt ?? null,
    updatedByName: y?.updatedByName ?? null,
    // 年税額の計算（12 月の給与計算での精算）は mock では行わない
    result: null,
    withholdingSlip: slipAvailable(request, e.id, year),
  } as YearEnd
}

/** 金額：省略は 0、円なので小数は不可（与后台 Money.requireScale 一致） */
const yen = (v: string | null | undefined) => (v ? String(Number(v)) : '0')
const hasDecimals = (v: string | null | undefined) => !!v && /\.\d*[1-9]/.test(v)

/** 申請・再申請の検査：申請時の版本号で、確定していないこと */
function submittable(request: Request, y: MockYearEnd, version: number | null | undefined) {
  const conflict = checkVersion(request, y, { version: version ?? 0 })
  if (conflict) return conflict
  if (y.confirmed) return mockError(request, MESSAGES.yearEndConfirmed, 409)
  return null
}

/** 承認されたとき（db.ts の approvalTypes から）：申請後に申告が変更されていたら承認しない */
export function confirmYearEnd(p: YearEndPayload, request: Request) {
  const y = db.yearEnds.find((x) => x.id === p.declarationId)
  if (!y || y.version !== p.version || y.confirmed)
    return mockError(request, MESSAGES.approvalTargetChanged, 409)
  Object.assign(y, {
    confirmed: true,
    confirmedAt: new Date().toISOString(),
    confirmedByName: system.currentUser(request)?.name ?? null,
    version: y.version + 1,
  })
}

const summary = (y: MockYearEnd) => {
  const e = employeeOf(y.employeeId)!
  return `${e.code} ${e.name} ${y.year}`
}

/** 申告を読む前の共通検査：社員・権限・対象（正社員・契約社員） */
function employeeFor(request: Request, id: unknown, edit = false): Employee | Response {
  const e = employeeOf(id)
  if (!e) return mockError(request, MESSAGES.employeeNotFound, 404)
  if (!(edit ? canEdit : canView)(request, e)) return forbidden(request)
  if (!leaveEligible(e)) return mockError(request, MESSAGES.yearEndNotEligible, 400)
  return e
}

/** 年末調整の申告（与后台 YearEndController 一致） */
export const yearEndHandlers = [
  http.get(`${API}/year-end`, ({ request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    const params = new URL(request.url).searchParams
    const year = yearParam(request)
    if (!year) return mockError(request, MESSAGES.badRequest, 400, 'year')
    const status = params.get('status') || null
    if (status && !(YEAR_END_STATES as readonly string[]).includes(status))
      return mockError(request, MESSAGES.badRequest, 400)
    const deptId = params.get('deptId')
    const depts = deptId ? selfAndDescendants(deptId) : null
    const kw = params.get('keyword')?.trim().toLowerCase()
    const page = Math.max(Number(params.get('page')) || 1, 1)
    const pageSize = Math.min(Math.max(Number(params.get('pageSize')) || 10, 1), 100)
    const yearEnd = `${year}-12-31`
    const rows: YearEndRow[] = db.employees
      .filter(leaveEligible)
      .filter((e) => e.hireDate <= yearEnd && (!e.retireDate || e.retireDate >= yearEnd))
      .filter((e) => !depts || (!!e.deptId && depts.has(e.deptId)))
      .filter((e) => !kw || [e.code, e.name, e.nameKana].some((v) => v.toLowerCase().includes(kw)))
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((e) => {
        const y = find(e.id, year)
        return {
          employeeId: e.id,
          employeeCode: e.code,
          employeeName: e.name,
          employeeType: e.type,
          deptName: db.depts.find((d) => d.id === e.deptId)?.name ?? null,
          declarationId: y?.id ?? null,
          status: stateOf(y),
          dependents: y?.dependents.length ?? 0,
          difference: null,
          updatedAt: y?.updatedAt ?? null,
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
  http.get(`${API}/year-end/mine`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const me = system.currentUser(request)
    const employee = db.employees.find((e) => e.userId === me?.id)
    if (!employee) return mockError(request, MESSAGES.myEmployeeNotFound, 404)
    if (!leaveEligible(employee)) return mockError(request, MESSAGES.yearEndNotEligible, 400)
    const year = yearParam(request)
    if (!year) return mockError(request, MESSAGES.badRequest, 400, 'year')
    return HttpResponse.json(present(request, employee, year))
  }),
  http.get(`${API}/year-end/employees/:employeeId`, ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const employee = employeeFor(request, params.employeeId)
    if (employee instanceof Response) return employee
    const year = yearParam(request)
    if (!year) return mockError(request, MESSAGES.badRequest, 400, 'year')
    return HttpResponse.json(present(request, employee, year))
  }),
  http.get(`${API}/year-end/withholding-slips`, ({ request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    const year = yearParam(request)
    if (!year) return mockError(request, MESSAGES.badRequest, 400, 'year')
    const deptId = new URL(request.url).searchParams.get('deptId')
    const depts = deptId ? selfAndDescendants(deptId) : null
    const paid = db.employees
      .filter((e) => paidIn(e.id, year).length > 0)
      .filter((e) => !depts || (!!e.deptId && depts.has(e.deptId)))
      .sort((a, b) => a.code.localeCompare(b.code))
    if (paid.length === 0) return mockError(request, MESSAGES.withholdingSlipNoPay, 404)
    return slipPdf([
      `WITHHOLDING SLIPS ${year}`,
      ...paid.map((e) => e.code),
      'Mock PDF: the real layout is generated by the backend.',
    ])
  }),
  http.get(`${API}/year-end/employees/:employeeId/withholding-slip`, ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const employee = employeeOf(params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    if (!canView(request, employee)) return forbidden(request)
    const year = yearParam(request)
    if (!year) return mockError(request, MESSAGES.badRequest, 400, 'year')
    const runs = paidIn(employee.id, year)
    if (runs.length === 0) return mockError(request, MESSAGES.withholdingSlipNoPay, 404)
    if (!slipAvailable(request, employee.id, year))
      return mockError(request, MESSAGES.withholdingSlipNotReady, 409)
    return slipPdf([
      `WITHHOLDING SLIP ${year}`,
      employee.code,
      'Mock PDF: the real layout is generated by the backend.',
    ])
  }),
  http.get(`${API}/year-end/:id`, ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const y = db.yearEnds.find((x) => x.id === params.id)
    if (!y) return mockError(request, MESSAGES.yearEndNotFound, 404)
    const employee = employeeOf(y.employeeId)!
    if (!canView(request, employee)) return forbidden(request)
    return HttpResponse.json(present(request, employee, y.year))
  }),
  // 保存（配偶者・扶養親族は丸ごと入れ替え）：本人または代理入力、未提出か差し戻しのときだけ
  http.put(`${API}/year-end/employees/:employeeId`, async ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const employee = employeeFor(request, params.employeeId, true)
    if (employee instanceof Response) return employee
    const year = yearParam(request)
    if (!year) return mockError(request, MESSAGES.badRequest, 400, 'year')
    const body = (await request.json()) as YearEndFormValues
    const existing = find(employee.id, year)
    if (existing) {
      const state = stateOf(existing)
      if (state === 'confirmed') return mockError(request, MESSAGES.yearEndConfirmed, 409)
      if (state === 'pending') return mockError(request, MESSAGES.yearEndPending, 409)
      const conflict = checkVersion(request, existing, body)
      if (conflict) return conflict
    } else {
      const conflict = checkVersion(request, { version: 0 }, body)
      if (conflict) return conflict
    }
    for (const k of YEAR_END_AMOUNT_FIELDS)
      if (hasDecimals(body[k])) return mockError(request, MESSAGES.yearEndAmountScale, 400, k)
    if (body.selfDisability === 'special_cohabiting')
      return mockError(request, MESSAGES.badRequest, 400, 'selfDisability')
    let spouse = false
    for (const [i, d] of body.dependents.entries()) {
      if (d.relation === 'spouse') {
        if (spouse)
          return mockError(
            request,
            MESSAGES.yearEndSpouseDuplicate,
            400,
            `dependents[${i}].relation`,
          )
        spouse = true
      }
      if (d.birthDate > today())
        return mockError(request, MESSAGES.yearEndBirthDate, 400, `dependents[${i}].birthDate`)
      if (hasDecimals(d.income))
        return mockError(request, MESSAGES.yearEndAmountScale, 400, `dependents[${i}].income`)
    }
    // 添付：新しく指定したファイルはアップロード済みであること（与后台一致）
    const known = new Set(existing?.files.map((f) => f.id) ?? [])
    const ids = body.files == null ? null : [...new Set(body.files)]
    if (ids?.some((id) => !known.has(id) && !system.state.files.has(id)))
      return mockError(request, MESSAGES.fileNotFound, 400, 'files')
    const files =
      ids === null
        ? (existing?.files ?? [])
        : ids
            .map(
              (id) => existing?.files.find((f) => f.id === id) ?? system.state.files.get(id)?.info,
            )
            .filter((f) => !!f)
    const y: MockYearEnd = existing ?? {
      ...ZERO,
      id: `ye-${db.nextId++}`,
      employeeId: employee.id,
      year,
      confirmed: false,
      selfDisability: 'none',
      widow: 'none',
      workingStudent: false,
      prevCompany: null,
      note: null,
      dependents: [],
      files: [],
      version: 0,
      confirmedAt: null,
      confirmedByName: null,
      updatedAt: null,
      updatedByName: null,
    }
    if (!existing) db.yearEnds.push(y)
    Object.assign(y, {
      selfDisability: body.selfDisability ?? 'none',
      widow: body.widow ?? 'none',
      workingStudent: !!body.workingStudent,
      ...Object.fromEntries(YEAR_END_AMOUNT_FIELDS.map((k) => [k, yen(body[k])])),
      prevCompany: body.prevCompany?.trim() || null,
      note: body.note?.trim() || null,
      dependents: body.dependents.map((d) => ({
        name: d.name.trim(),
        nameKana: d.nameKana?.trim() || null,
        relation: d.relation,
        birthDate: d.birthDate,
        income: yen(d.income),
        livingTogether: d.livingTogether ?? true,
        disability: d.disability ?? 'none',
        nonResident: !!d.nonResident,
        note: d.note?.trim() || null,
      })),
      files,
      version: existing ? y.version + 1 : 0,
      ...system.touched(request),
    })
    return HttpResponse.json(present(request, employee, year))
  }),
  // 提出（承認申請）。まだ保存していない申告は提出できない
  http.post(`${API}/year-end/employees/:employeeId/approval`, async ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const employee = employeeFor(request, params.employeeId, true)
    if (employee instanceof Response) return employee
    const year = yearParam(request)
    if (!year) return mockError(request, MESSAGES.badRequest, 400, 'year')
    const { version } = (await request.json()) as { version: number | null }
    const y = find(employee.id, year)
    if (!y) {
      const conflict = checkVersion(request, { version: 0 }, { version })
      if (conflict) return conflict
      return mockError(request, MESSAGES.yearEndNotSaved, 400)
    }
    const error = submittable(request, y, version)
    if (error) return error
    return system.submitApproval(request, YEAR_END_APPROVAL_TYPE, {
      summary: summary(y),
      payload: { declarationId: y.id, version: y.version },
      subjectKey: subject(y.id),
    })
  }),
  // 差し戻し後の再申請：修正後の最新の申告で申請し直す（申請した人だけ）
  http.put(`${API}/year-end/approvals/:approvalId`, async ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const { version } = (await request.json()) as { version: number }
    const current = system.approvalPayload(String(params.approvalId)) as YearEndPayload | undefined
    const y = current && db.yearEnds.find((x) => x.id === current.declarationId)
    if (!y) return mockError(request, MESSAGES.yearEndNotFound, 404)
    if (!canEdit(request, employeeOf(y.employeeId)!)) return forbidden(request)
    if (y.confirmed) return mockError(request, MESSAGES.yearEndConfirmed, 409)
    return system.resubmitApproval(request, String(params.approvalId), version, {
      summary: summary(y),
      payload: { declarationId: y.id, version: y.version },
    })
  }),
  // 確定した申告を差し戻す（人事、理由を本人に通知）
  http.post(`${API}/year-end/:id/reopen`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    const y = db.yearEnds.find((x) => x.id === params.id)
    if (!y) return mockError(request, MESSAGES.yearEndNotFound, 404)
    const body = (await request.json()) as { version: number; reason: string }
    const conflict = checkVersion(request, y, body)
    if (conflict) return conflict
    if (!y.confirmed) return mockError(request, MESSAGES.yearEndNotConfirmed, 409)
    Object.assign(y, {
      confirmed: false,
      confirmedAt: null,
      confirmedByName: null,
      version: y.version + 1,
    })
    const employee = employeeOf(y.employeeId)!
    if (employee.userId)
      system.notify(request, [employee.userId], {
        type: 'yearend.reopened',
        title: {
          'zh-CN': `${y.year} 年的年末调整申告被退回修改：${body.reason.trim()}`,
          ja: `${y.year} 年の年末調整の申告が差し戻されました：${body.reason.trim()}`,
          en: `Your year-end tax adjustment declaration for ${y.year} was returned for correction: ${body.reason.trim()}`,
        },
        link: `/year-end?year=${y.year}`,
      })
    return HttpResponse.json(present(request, employee, y.year))
  }),
]
