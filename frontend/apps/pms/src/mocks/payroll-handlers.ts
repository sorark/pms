import { delay, http, HttpResponse } from 'msw'
import { checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { shiftMonth } from '@/components/invoice/form-values'
import { db, system } from '@/mocks/db'
import { fill } from '@/mocks/invoice-issue'
import { mockInvoicePdf } from '@/mocks/invoice-pdf'
import { MESSAGES, taxTableInvalid } from '@/mocks/messages'
import { zenginFile } from '@/mocks/zengin'
import {
  demoTaxRows,
  type MockPayrollRate,
  type MockPayrollRun,
  type MockPayslip,
  type TaxRow,
} from '@/mocks/payroll-data'
import type { MockSalary } from '@/mocks/salary-data'
import type {
  MyPayslipRow,
  PayrollRate,
  PayrollRateFormValues,
  PayrollRun,
  PayrollRunDetail,
  PayrollRunFormValues,
  Payslip,
  PayslipFormValues,
  PayslipLineItem,
} from '@/types/payroll'

const API = '*/api'
const employed = (type: string | undefined) => type === 'regular' || type === 'contract'
/** 浮動小数の誤差を落とす */
const clean = (n: number) => Math.round(n * 1e6) / 1e6
/** 四捨五入（円） */
const halfUp = (n: number) => Math.round(clean(n))
/** 50 銭以下切り捨て・50 銭超切り上げ */
const halfDown = (n: number) => Math.ceil(clean(n) - 0.5)
const yen = (n: number) => String(n)
const SOCIAL = new Set(['HEALTH', 'CARE', 'PENSION', 'CHILD', 'EMPLOYMENT'])

function ratesList(): PayrollRate[] {
  const list = [...db.payrollRates].sort((a, b) => b.startMonth.localeCompare(a.startMonth))
  return list.map((r, i) => ({
    ...r,
    endMonth: i === 0 ? null : shiftMonth(list[i - 1].startMonth, -1),
  }))
}

const rateAt = (month: string) => ratesList().find((r) => r.startMonth <= month)

/** 源泉所得税（与后台 WithholdingTaxTable.tax 相同）。その年の表がなければ null */
function incomeTax(year: number, amount: number, column: string, dependents: number) {
  const table = db.taxTables.find((t) => t.year === year)
  if (!table) return null
  if (amount <= 0) return 0
  const row = [...table.rows]
    .sort((a, b) => b.lower - a.lower)
    .find((r: TaxRow) => r.lower <= amount && (r.upper == null || amount < r.upper))
  if (!row) return 0
  const over = amount - row.lower
  if (column === 'otsu') return Math.floor(row.otsu + Math.floor((over * row.otsuRate) / 100))
  let tax = row.ko[Math.min(dependents, 7)] + Math.floor((over * row.koRate) / 100)
  if (dependents > 7) tax -= (dependents - 7) * 1610
  return Math.max(0, Math.floor(tax))
}

/** 誕生日の前日の属する月から age 歳 */
function reached(birthDate: string | null | undefined, age: number, month: string) {
  if (!birthDate) return false
  const [y, m, d] = birthDate.split('-').map(Number)
  const before = new Date(Date.UTC(y + age, m - 1, d - 1))
  const ym = `${before.getUTCFullYear()}-${String(before.getUTCMonth() + 1).padStart(2, '0')}`
  return ym <= month
}

function scheduledDays(month: string) {
  const [y, m] = month.split('-').map(Number)
  const holidays = new Set(db.holidays.map((h) => h.date))
  let days = 0
  for (let d = 1; d <= new Date(Date.UTC(y, m, 0)).getUTCDate(); d++) {
    const date = new Date(Date.UTC(y, m - 1, d))
    const iso = date.toISOString().slice(0, 10)
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6 && !holidays.has(iso)) days++
  }
  return days
}

/** 既定の支給日：翌月 25 日、休日なら前の営業日 */
function defaultPayDate(month: string) {
  const [y, m] = shiftMonth(month, 1).split('-').map(Number)
  const holidays = new Set(db.holidays.map((h) => h.date))
  const date = new Date(Date.UTC(y, m - 1, 25))
  const iso = () => date.toISOString().slice(0, 10)
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6 || holidays.has(iso()))
    date.setUTCDate(date.getUTCDate() - 1)
  return iso()
}

function salaryAt(employeeId: string, month: string): MockSalary | undefined {
  return db.salaries
    .filter((s) => s.employeeId === employeeId && s.startMonth <= month)
    .sort((a, b) => b.startMonth.localeCompare(a.startMonth))[0]
}

function eligible(month: string) {
  const first = `${month}-01`
  const last = `${month}-31`
  return db.employees
    .filter((e) => employed(e.type))
    .filter((e) => (!e.hireDate || e.hireDate <= last) && (!e.retireDate || e.retireDate >= first))
    .sort((a, b) => a.code.localeCompare(b.code))
}

/** 与后台 PayrollCalculator.calculate 相同（mock の通貨は JPY だけ） */
function calculate(run: MockPayrollRun, employeeId: string, s: MockSalary, rate: MockPayrollRate) {
  const e = db.employees.find((x) => x.id === employeeId)!
  const month = run.month
  const warnings: string[] = []
  const wm = db.workMonths.find((w) => w.employeeId === employeeId && w.month === month)
  const approved = !!wm?.approved
  if (!approved) warnings.push('worktime_not_approved')
  const total = approved ? Number(wm.totalHours) : 0
  const overtime = approved ? Number(wm.overtimeHours) : 0
  const holiday = approved ? Number(wm.holidayHours) : 0
  const absence = approved
    ? new Set(wm.entries.filter((x) => x.category === 'absence').map((x) => x.date)).size
    : 0
  if ((e.hireDate && e.hireDate > `${month}-01`) || (e.retireDate && e.retireDate < `${month}-28`))
    warnings.push('mid_month')
  const days = scheduledDays(month)

  const lines: PayslipLineItem[] = []
  const earn = (code: string, name: string, amount: number, taxable: boolean) =>
    lines.push({ kind: 'earning', code, name, amount: yen(amount), taxable })
  const deduct = (code: string, name: string, amount: number) =>
    lines.push({ kind: 'deduction', code, name, amount: yen(amount), taxable: false })
  earn('BASE', '基本給', Number(s.baseSalary), true)
  let base = Number(s.baseSalary)
  for (const a of s.allowances) {
    earn('ALLOWANCE', a.name, Number(a.amount), a.taxable)
    if (a.overtimeBase) base += Number(a.amount)
  }
  const unit = base / Number(rate.monthlyHours)
  const legal =
    overtime * unit * Number(rate.overtimePremium) + holiday * unit * Number(rate.holidayPremium)
  let overtimePay: number
  // 管理監督者：残業・休日出勤の割増なし（与后台 PayrollCalculator 相同）
  if (s.managerial) overtimePay = 0
  else if (s.fixedOvertimePay != null && s.includedHours != null) {
    earn('FIXED_OVERTIME', '固定残業代', Number(s.fixedOvertimePay), true)
    const excess = Math.max(0, total - Number(s.includedHours))
    overtimePay = excess * unit * Number(rate.overtimePremium)
    const shortfall = legal - Number(s.fixedOvertimePay) - overtimePay
    if (halfUp(shortfall) > 0) {
      overtimePay += shortfall
      warnings.push('legal_topup')
    }
  } else overtimePay = legal
  overtimePay = halfUp(overtimePay)
  if (overtimePay > 0) earn('OVERTIME', '残業手当', overtimePay, true)
  if (absence > 0 && days > 0) earn('ABSENCE', '欠勤控除', -halfUp((base * absence) / days), true)
  const gross = lines.reduce((sum, l) => sum + Number(l.amount), 0)

  const half = (standard: string | null | undefined, r: string) =>
    halfDown((Number(standard) * Number(r)) / 100 / 2)
  if (s.socialInsurance) {
    deduct('HEALTH', '健康保険', half(s.healthStandard, rate.healthRate))
    if (reached(e.birthDate, 40, month) && !reached(e.birthDate, 65, month))
      deduct('CARE', '介護保険', half(s.healthStandard, rate.careRate))
    if (Number(rate.childRate) > 0)
      deduct('CHILD', '子ども・子育て支援金', half(s.healthStandard, rate.childRate))
    if (!reached(e.birthDate, 70, month))
      deduct('PENSION', '厚生年金', half(s.pensionStandard, rate.pensionRate))
  }
  if (s.employmentInsurance)
    deduct('EMPLOYMENT', '雇用保険', halfDown((gross * Number(rate.employmentRate)) / 100))
  const social = lines
    .filter((l) => SOCIAL.has(l.code))
    .reduce((sum, l) => sum + Number(l.amount), 0)
  const taxable = lines
    .filter((l) => l.kind === 'earning' && l.taxable)
    .reduce((sum, l) => sum + Number(l.amount), 0)
  const tax = incomeTax(
    Number(run.payDate.slice(0, 4)),
    Math.max(0, taxable - social),
    s.taxColumn,
    s.dependents,
  )
  if (tax == null) warnings.push('tax_table_missing')
  deduct('INCOME_TAX', '源泉所得税', tax ?? 0)
  const payMonth = run.payDate.slice(0, 7)
  const [py, pm] = payMonth.split('-').map(Number)
  const fiscalYear = pm >= 6 ? py : py - 1
  const rt = db.residentTaxes.find(
    (t) => t.employeeId === employeeId && t.fiscalYear === fiscalYear,
  )
  const residentTax = rt ? Number(pm === 6 ? rt.juneAmount : rt.monthlyAmount) : 0
  if (residentTax > 0) deduct('RESIDENT_TAX', '住民税', residentTax)

  return {
    currency: s.currency,
    workHours: total.toFixed(2),
    overtimeHours: overtime.toFixed(2),
    holidayHours: holiday.toFixed(2),
    absenceDays: absence.toFixed(1),
    scheduledDays: days,
    hourlyUnit: unit.toFixed(2),
    warnings,
    adjusted: false,
    lines,
  }
}

function totals(lines: PayslipLineItem[]) {
  let gross = 0
  let taxable = 0
  let deductions = 0
  for (const l of lines) {
    if (l.kind === 'earning') {
      gross += Number(l.amount)
      if (l.taxable) taxable += Number(l.amount)
    } else deductions += Number(l.amount)
  }
  return { gross, taxable, deductions, net: gross - deductions }
}

function calculateAll(run: MockPayrollRun, request: Request | null) {
  const rate = rateAt(run.month)!
  const touched = request ? system.touched(request) : null
  const audit = {
    updatedAt: touched?.updatedAt ?? run.updatedAt,
    updatedByName: touched?.updatedByName ?? null,
  }
  const keep: MockPayslip[] = []
  for (const e of eligible(run.month)) {
    const s = salaryAt(e.id, run.month)
    if (!s) continue
    const prev = db.payslips.find((p) => p.runId === run.id && p.employeeId === e.id)
    keep.push({
      id: prev?.id ?? `slip-${db.nextId++}`,
      runId: run.id,
      employeeId: e.id,
      ...calculate(run, e.id, s, rate),
      version: prev ? prev.version + 1 : 0,
      ...audit,
    })
  }
  db.payslips = [...db.payslips.filter((p) => p.runId !== run.id), ...keep]
}

/** 演示用の 2026-11 の給与計算（下書き）。初回参照時に作る */
export function ensureSeeded() {
  if (db.payrollSeeded) return
  db.payrollSeeded = true
  if (db.payrollRuns.some((r) => r.month === '2026-11')) return
  const now = new Date().toISOString()
  const run: MockPayrollRun = {
    id: 'pr-1',
    month: '2026-11',
    payDate: defaultPayDate('2026-11'),
    status: 'draft',
    confirmedAt: null,
    confirmedByName: null,
    note: null,
    version: 0,
    createdAt: now,
    createdByName: null,
    updatedAt: now,
    updatedByName: null,
  }
  db.payrollRuns.push(run)
  calculateAll(run, null)
}

function runResponse(run: MockPayrollRun): PayrollRun {
  const slips = db.payslips.filter((p) => p.runId === run.id)
  const sum = (k: 'gross' | 'deductions' | 'net') =>
    yen(slips.reduce((s, p) => s + totals(p.lines)[k], 0))
  return {
    ...run,
    headcount: slips.length,
    gross: sum('gross'),
    deductions: sum('deductions'),
    net: sum('net'),
    currency: slips.length ? slips[0].currency : null,
    warningCount: slips.filter((p) => p.warnings.length > 0).length,
  }
}

function detail(run: MockPayrollRun): PayrollRunDetail {
  const slips = db.payslips.filter((p) => p.runId === run.id)
  const included = new Set(slips.map((p) => p.employeeId))
  return {
    run: runResponse(run),
    payslips: slips
      .map((p) => {
        const e = db.employees.find((x) => x.id === p.employeeId)!
        const t = totals(p.lines)
        return {
          id: p.id,
          employeeId: e.id,
          code: e.code,
          name: e.name,
          deptId: e.deptId ?? null,
          gross: yen(t.gross),
          deductions: yen(t.deductions),
          net: yen(t.net),
          currency: p.currency,
          warnings: p.warnings,
          adjusted: p.adjusted,
        }
      })
      .sort((a, b) => a.code.localeCompare(b.code)),
    missing: eligible(run.month)
      .filter((e) => !included.has(e.id))
      .map((e) => ({ employeeId: e.id, code: e.code, name: e.name })),
  }
}

function payslipResponse(run: MockPayrollRun, p: MockPayslip): Payslip {
  const e = db.employees.find((x) => x.id === p.employeeId)!
  const t = totals(p.lines)
  return {
    ...p,
    month: run.month,
    payDate: run.payDate,
    runStatus: run.status,
    code: e.code,
    name: e.name,
    gross: yen(t.gross),
    taxable: yen(t.taxable),
    deductions: yen(t.deductions),
    net: yen(t.net),
  }
}

/** system.created の姓名（省略可）を null にそろえる */
function audited(a: {
  createdAt: string
  createdByName?: string | null
  updatedAt: string
  updatedByName?: string | null
}) {
  return { ...a, createdByName: a.createdByName ?? null, updatedByName: a.updatedByName ?? null }
}

/** 確定したら明細の本人に通知（与后台相同） */
function notifyConfirmed(request: Request, run: MockPayrollRun) {
  const users = db.payslips
    .filter((p) => p.runId === run.id)
    .map((p) => db.employees.find((e) => e.id === p.employeeId)?.userId)
    .filter((u): u is string => !!u)
  if (users.length === 0) return
  system.notify(request, users, {
    type: 'payroll.payslip',
    title: {
      'zh-CN': `${run.month} 勤务月的工资明细（支付日 ${run.payDate}）已发布`,
      ja: `${run.month} 勤務分の給与明細（支給日 ${run.payDate}）を公開しました`,
      en: `Your payslip for ${run.month} (paid on ${run.payDate}) is ready`,
    },
    link: '/payslips',
  })
}

const myEmployee = (request: Request) => {
  const userId = system.currentUser(request)?.id
  return userId ? db.employees.find((e) => e.userId === userId) : undefined
}

/** 本人の確定した明細（他人・確定前は undefined） */
function mySlip(request: Request, id: unknown) {
  const me = myEmployee(request)
  const slip = db.payslips.find((p) => p.id === id && p.employeeId === me?.id)
  const run = slip && findRun(slip.runId)
  return slip && run && run.status === 'confirmed' ? { slip, run } : undefined
}

function pdfOf(run: MockPayrollRun, slip: MockPayslip) {
  const e = db.employees.find((x) => x.id === slip.employeeId)!
  const t = totals(slip.lines)
  return new HttpResponse(
    mockInvoicePdf([
      run.status === 'confirmed' ? 'PAYSLIP' : 'PAYSLIP (NOT CONFIRMED)',
      `${run.month} ${e.code}`,
      `gross ${t.gross} / deductions ${t.deductions} / net ${t.net}`,
      'Mock PDF: the real layout is generated by the backend.',
    ]),
    { headers: { 'Content-Type': 'application/pdf' } },
  )
}

function findRun(id: unknown) {
  return db.payrollRuns.find((r) => r.id === id)
}

/** 下書きでなければ 409 */
function draftOnly(request: Request, run: MockPayrollRun) {
  return run.status === 'draft' ? undefined : mockError(request, MESSAGES.payrollRunConfirmed, 409)
}

export const payrollHandlers = [
  // 料率
  http.get(`${API}/payroll/rates`, ({ request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    return HttpResponse.json(ratesList())
  }),
  http.post(`${API}/payroll/rates`, async ({ request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    const data = (await request.json()) as PayrollRateFormValues
    if (db.payrollRates.some((r) => r.startMonth === data.startMonth))
      return mockError(request, MESSAGES.payrollRateExists, 409, 'startMonth')
    const rate = rateValues(data)
    const created: MockPayrollRate = {
      id: `prate-${db.nextId++}`,
      ...rate,
      version: 0,
      ...system.created(request),
    }
    db.payrollRates.push(created)
    return HttpResponse.json(
      ratesList().find((r) => r.id === created.id),
      { status: 201 },
    )
  }),
  http.put(`${API}/payroll/rates/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    const before = db.payrollRates.find((r) => r.id === params.id)
    if (!before) return mockError(request, MESSAGES.payrollRateNotFound, 404)
    const data = (await request.json()) as PayrollRateFormValues
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    if (db.payrollRates.some((r) => r.startMonth === data.startMonth && r.id !== before.id))
      return mockError(request, MESSAGES.payrollRateExists, 409, 'startMonth')
    const after = {
      ...before,
      ...rateValues(data),
      version: before.version + 1,
      ...system.touched(request),
    }
    db.payrollRates = db.payrollRates.map((r) => (r.id === before.id ? after : r))
    return HttpResponse.json(ratesList().find((r) => r.id === after.id))
  }),
  http.delete(`${API}/payroll/rates/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    const before = db.payrollRates.find((r) => r.id === params.id)
    if (!before) return mockError(request, MESSAGES.payrollRateNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.payrollRates = db.payrollRates.filter((r) => r.id !== before.id)
    return new HttpResponse(null, { status: 204 })
  }),

  // 源泉徴収税額表
  http.get(`${API}/payroll/tax-tables`, ({ request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    return HttpResponse.json(
      [...db.taxTables]
        .sort((a, b) => b.year - a.year)
        .map((t) => ({
          year: t.year,
          rowCount: t.rows.length,
          note: t.note,
          importedAt: t.importedAt,
        })),
    )
  }),
  http.post(`${API}/payroll/tax-tables/:year`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    await delay(100)
    const year = Number(params.year)
    const form = await request.formData()
    const file = form.get('file') as File
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
    const note = (form.get('note') as string | null) || null
    // Excel（.xlsx の zip・.xls の OLE2）：mock では解析せず、演示の税額表で置き換える（解析は后台 WithholdingTaxXlsx・XlsText）
    const xls = head[0] === 0xd0 && head[1] === 0xcf && head[2] === 0x11 && head[3] === 0xe0
    if (xls || (head[0] === 0x50 && head[1] === 0x4b)) {
      const rows = demoTaxRows()
      db.taxTables = [
        ...db.taxTables.filter((t) => t.year !== year),
        { year, rows, note, importedAt: new Date().toISOString() },
      ]
      return HttpResponse.json({ year, rowCount: rows.length })
    }
    const rows: TaxRow[] = []
    const lines = (await file.text()).replace(/^\uFEFF/, '').split(/\r?\n/)
    for (const [i, line] of lines.entries()) {
      const cells = line.split(',').map((c) => c.trim())
      if (!cells[0] || Number.isNaN(Number(cells[0]))) continue
      const n = (v: string) => Number(v.replace(/[,円]/g, ''))
      if (cells.length < 11 || cells.slice(2, 11).some((c) => c === '' || Number.isNaN(n(c))))
        return mockError(request, taxTableInvalid(i + 1), 400, 'file')
      rows.push({
        lower: n(cells[0]),
        upper: cells[1] ? n(cells[1]) : null,
        ko: cells.slice(2, 10).map(n),
        otsu: n(cells[10]),
        koRate: cells[11] ? n(cells[11]) : 0,
        otsuRate: cells[12] ? n(cells[12]) : 0,
      })
    }
    if (rows.length === 0) return mockError(request, MESSAGES.taxTableEmpty, 400, 'file')
    db.taxTables = [
      ...db.taxTables.filter((t) => t.year !== year),
      { year, rows, note, importedAt: new Date().toISOString() },
    ]
    return HttpResponse.json({ year, rowCount: rows.length })
  }),

  // 給与計算
  http.get(`${API}/payroll/runs`, ({ request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    ensureSeeded()
    const params = new URL(request.url).searchParams
    const page = Number(params.get('page') ?? 1)
    const pageSize = Number(params.get('pageSize') ?? 10)
    const all = [...db.payrollRuns].sort((a, b) => b.month.localeCompare(a.month))
    return HttpResponse.json({
      list: all.slice((page - 1) * pageSize, page * pageSize).map(runResponse),
      total: all.length,
      page,
      pageSize,
    })
  }),
  http.get(`${API}/payroll/runs/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    ensureSeeded()
    const run = findRun(params.id)
    if (!run) return mockError(request, MESSAGES.payrollRunNotFound, 404)
    return HttpResponse.json(detail(run))
  }),
  http.post(`${API}/payroll/runs`, async ({ request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    ensureSeeded()
    await delay(100)
    const data = (await request.json()) as PayrollRunFormValues
    if (db.payrollRuns.some((r) => r.month === data.month))
      return mockError(request, MESSAGES.payrollRunExists, 409, 'month')
    if (!rateAt(data.month)) return mockError(request, MESSAGES.payrollRateMissing, 400)
    const run: MockPayrollRun = {
      id: `pr-${db.nextId++}`,
      month: data.month,
      payDate: data.payDate ?? defaultPayDate(data.month),
      status: 'draft',
      confirmedAt: null,
      confirmedByName: null,
      note: data.note ?? null,
      version: 0,
      ...audited(system.created(request)),
    }
    db.payrollRuns.push(run)
    calculateAll(run, request)
    return HttpResponse.json(detail(run), { status: 201 })
  }),
  http.put(`${API}/payroll/runs/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    const run = findRun(params.id)
    if (!run) return mockError(request, MESSAGES.payrollRunNotFound, 404)
    const data = (await request.json()) as {
      payDate: string
      note?: string | null
      version: number
    }
    const conflict = checkVersion(request, run, data) ?? draftOnly(request, run)
    if (conflict) return conflict
    Object.assign(run, {
      payDate: data.payDate,
      note: data.note ?? null,
      version: run.version + 1,
      ...system.touched(request),
    })
    calculateAll(run, request)
    return HttpResponse.json(detail(run))
  }),
  ...(['recalculate', 'confirm', 'reopen'] as const).map((action) =>
    http.post(`${API}/payroll/runs/:id/${action}`, async ({ params, request }) => {
      const denied = system.authorize(request, 'payroll:edit')
      if (denied) return denied
      const run = findRun(params.id)
      if (!run) return mockError(request, MESSAGES.payrollRunNotFound, 404)
      const data = (await request.json()) as { version: number }
      const conflict = checkVersion(request, run, data)
      if (conflict) return conflict
      if (action === 'reopen') {
        if (run.status === 'draft') return mockError(request, MESSAGES.payrollRunNotConfirmed, 409)
        Object.assign(run, {
          status: 'draft',
          confirmedAt: null,
          confirmedByName: null,
          version: run.version + 1,
          ...system.touched(request),
        })
      } else {
        const notDraft = draftOnly(request, run)
        if (notDraft) return notDraft
        if (action === 'recalculate') calculateAll(run, request)
        else {
          const touched = system.touched(request)
          notifyConfirmed(request, run)
          Object.assign(run, {
            status: 'confirmed',
            confirmedAt: touched.updatedAt,
            confirmedByName: touched.updatedByName,
            version: run.version + 1,
            ...touched,
          })
        }
      }
      return HttpResponse.json(detail(run))
    }),
  ),
  http.delete(`${API}/payroll/runs/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    const run = findRun(params.id)
    if (!run) return mockError(request, MESSAGES.payrollRunNotFound, 404)
    const conflict = checkVersion(request, run, versionParam(request)) ?? draftOnly(request, run)
    if (conflict) return conflict
    db.payrollRuns = db.payrollRuns.filter((r) => r.id !== run.id)
    db.payslips = db.payslips.filter((p) => p.runId !== run.id)
    return new HttpResponse(null, { status: 204 })
  }),

  // 明細
  http.get(`${API}/payroll/runs/:runId/payslips/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    const run = findRun(params.runId)
    const slip = db.payslips.find((p) => p.id === params.id && p.runId === params.runId)
    if (!run || !slip) return mockError(request, MESSAGES.payslipNotFound, 404)
    return HttpResponse.json(payslipResponse(run, slip))
  }),
  http.put(`${API}/payroll/runs/:runId/payslips/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    const run = findRun(params.runId)
    const slip = db.payslips.find((p) => p.id === params.id && p.runId === params.runId)
    if (!run || !slip) return mockError(request, MESSAGES.payslipNotFound, 404)
    const notDraft = draftOnly(request, run)
    if (notDraft) return notDraft
    const data = (await request.json()) as PayslipFormValues
    const conflict = checkVersion(request, slip, data)
    if (conflict) return conflict
    Object.assign(slip, {
      lines: data.lines.map((l) => ({ ...l, taxable: l.kind === 'earning' && l.taxable })),
      adjusted: true,
      version: slip.version + 1,
      ...system.touched(request),
    })
    return HttpResponse.json(payslipResponse(run, slip))
  }),
  http.post(`${API}/payroll/runs/:runId/payslips/:id/recalculate`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    const run = findRun(params.runId)
    const slip = db.payslips.find((p) => p.id === params.id && p.runId === params.runId)
    if (!run || !slip) return mockError(request, MESSAGES.payslipNotFound, 404)
    const notDraft = draftOnly(request, run)
    if (notDraft) return notDraft
    const data = (await request.json()) as { version: number }
    const conflict = checkVersion(request, slip, data)
    if (conflict) return conflict
    const s = salaryAt(slip.employeeId, run.month)
    if (!s) return mockError(request, MESSAGES.salaryMissing, 400)
    Object.assign(slip, calculate(run, slip.employeeId, s, rateAt(run.month)!), {
      version: slip.version + 1,
      ...system.touched(request),
    })
    return HttpResponse.json(payslipResponse(run, slip))
  }),
  http.get(`${API}/payroll/runs/:runId/payslips/:id/pdf`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    const run = findRun(params.runId)
    const slip = db.payslips.find((p) => p.id === params.id && p.runId === params.runId)
    if (!run || !slip) return mockError(request, MESSAGES.payslipNotFound, 404)
    return pdfOf(run, slip)
  }),
  http.post(`${API}/payroll/runs/:id/export`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    const run = findRun(params.id)
    if (!run) return mockError(request, MESSAGES.payrollRunNotFound, 404)
    return system.submitJob(request, {
      type: 'payroll.export',
      title: { 'zh-CN': '导出工资计算', ja: '給与計算の出力', en: 'Export payroll' },
      durationMs: 800,
      run: (lang) => {
        const L = {
          'zh-CN': ['社员编码', '姓名', '总支给额', '控除合计', '差引支给额'],
          ja: ['社員コード', '氏名', '総支給額', '控除合計', '差引支給額'],
          en: ['Employee code', 'Name', 'Gross pay', 'Total deductions', 'Net pay'],
        }[lang]
        const rows = detail(run).payslips.map((p) =>
          [p.code, p.name, p.gross, p.deductions, p.net].join(','),
        )
        return {
          file: {
            name: `payroll-${run.month.replace('-', '')}.csv`,
            content: '\uFEFF' + [L.join(','), ...rows].join('\r\n') + '\r\n',
            contentType: 'text/csv',
          },
          message: {
            'zh-CN': `已导出 ${run.month} 的工资计算`,
            ja: `${run.month} の給与計算を出力しました`,
            en: `Exported the payroll for ${run.month}`,
          }[lang],
        }
      },
    })
  }),
  http.get(`${API}/payroll/runs/:id/zengin`, ({ params, request }) => {
    const denied =
      system.authorize(request, 'payroll:edit') ?? system.authorize(request, 'employee:bank')
    if (denied) return denied
    const run = findRun(params.id)
    if (!run) return mockError(request, MESSAGES.payrollRunNotFound, 404)
    if (run.status !== 'confirmed') return mockError(request, MESSAGES.payrollRunNotConfirmed, 409)
    if (!db.company.payer) return mockError(request, MESSAGES.zenginPayerMissing, 400)
    const slips = db.payslips
      .filter((p) => p.runId === run.id && totals(p.lines).net > 0)
      .map((p) => ({ p, e: db.employees.find((e) => e.id === p.employeeId)! }))
      .sort((a, b) => a.e.code.localeCompare(b.e.code))
    const missing = slips.find(({ e }) => !db.bankAccounts.some((a) => a.employeeId === e.id))
    if (missing) return mockError(request, fill(MESSAGES.zenginAccountMissing, missing.e.name), 400)
    const text = zenginFile(
      run.payDate,
      slips.map(({ p, e }) => ({
        account: db.bankAccounts.find((a) => a.employeeId === e.id)!,
        amount: String(totals(p.lines).net),
      })),
    )
    return new HttpResponse(text, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': `attachment; filename="zengin-salary-${run.payDate.replaceAll('-', '')}.txt"`,
      },
    })
  }),

  // 本人の給与明細（確定したものだけ）
  http.get(`${API}/payroll/my`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    ensureSeeded()
    const me = myEmployee(request)
    const rows: MyPayslipRow[] = db.payslips
      .filter((p) => p.employeeId === me?.id)
      .flatMap((p) => {
        const run = findRun(p.runId)
        if (!run || run.status !== 'confirmed') return []
        const t = totals(p.lines)
        return [
          {
            id: p.id,
            month: run.month,
            payDate: run.payDate,
            currency: p.currency,
            gross: yen(t.gross),
            deductions: yen(t.deductions),
            net: yen(t.net),
          },
        ]
      })
      .sort((a, b) => b.month.localeCompare(a.month))
    return HttpResponse.json(rows)
  }),
  http.get(`${API}/payroll/my/:id`, ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const found = mySlip(request, params.id)
    if (!found) return mockError(request, MESSAGES.payslipNotFound, 404)
    return HttpResponse.json({
      ...payslipResponse(found.run, found.slip),
      warnings: [],
      adjusted: false,
      updatedByName: null,
    })
  }),
  http.get(`${API}/payroll/my/:id/pdf`, ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const found = mySlip(request, params.id)
    if (!found) return mockError(request, MESSAGES.payslipNotFound, 404)
    return pdfOf(found.run, found.slip)
  }),
]

function rateValues(data: PayrollRateFormValues) {
  const fixed = (v: string, digits: number) => Number(v).toFixed(digits)
  return {
    startMonth: data.startMonth,
    healthRate: fixed(data.healthRate, 3),
    careRate: fixed(data.careRate, 3),
    pensionRate: fixed(data.pensionRate, 3),
    childRate: fixed(data.childRate, 3),
    employmentRate: fixed(data.employmentRate, 3),
    monthlyHours: fixed(data.monthlyHours, 2),
    overtimePremium: fixed(data.overtimePremium, 2),
    holidayPremium: fixed(data.holidayPremium, 2),
    note: data.note ?? null,
  }
}
