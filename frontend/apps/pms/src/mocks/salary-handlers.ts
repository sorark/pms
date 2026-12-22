import { delay, http, HttpResponse } from 'msw'
import { checkAmountScale, checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { db, system } from '@/mocks/db'
import { MESSAGES } from '@/mocks/messages'
import type { MockResidentTax, MockSalary } from '@/mocks/salary-data'
import { selfAndDescendants } from '@/mocks/worktime-handlers'
import type {
  ResidentTax,
  ResidentTaxFormValues,
  Salary,
  SalaryFormValues,
  SalaryListRow,
} from '@/types/salary'

const API = '*/api'
const employed = (type: string | undefined) => type === 'regular' || type === 'contract'
const sum = (values: string[]) => values.reduce((s, v) => s + Number(v), 0)

/** 与后台 SalaryService.allowanceTotal / monthlyTotal 相同（mock の通貨は JPY だけ） */
function totals(s: MockSalary) {
  const allowanceTotal = sum(s.allowances.map((a) => a.amount))
  const monthly = Number(s.baseSalary) + allowanceTotal + Number(s.fixedOvertimePay ?? 0)
  return { allowanceTotal: String(allowanceTotal), monthlyTotal: String(monthly) }
}

/** 社員の給与設定の履歴（新しい順）。適用終了月 = 次の設定の前月 */
function salariesOf(employeeId: string): Salary[] {
  const list = db.salaries
    .filter((s) => s.employeeId === employeeId)
    .sort((a, b) => b.startMonth.localeCompare(a.startMonth))
  return list.map((s, i) => ({
    ...s,
    ...totals(s),
    endMonth: i === 0 ? null : shiftMonth(list[i - 1].startMonth, -1),
  }))
}

const toResidentTax = (t: MockResidentTax): ResidentTax => ({
  ...t,
  annualAmount: String(Number(t.juneAmount) + Number(t.monthlyAmount) * 11),
})

/** 住民税の年度（6 月始まり） */
const fiscalYearOf = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return m >= 6 ? y : y - 1
}

/** 与后台 SalaryService.values 相同的検査 */
function validate(request: Request, data: SalaryFormValues, currency: string) {
  const scale =
    checkAmountScale(request, data.baseSalary, currency) ??
    checkAmountScale(request, data.fixedOvertimePay, currency)
  if (scale) return scale
  if ((data.includedHours == null) !== (data.fixedOvertimePay == null))
    return mockError(
      request,
      MESSAGES.fixedOvertimeIncomplete,
      400,
      data.includedHours == null ? 'includedHours' : 'fixedOvertimePay',
    )
  if (data.managerial && data.fixedOvertimePay != null)
    return mockError(request, MESSAGES.managerialFixedOvertime, 400, 'fixedOvertimePay')
  if (data.socialInsurance) {
    if (data.healthStandard == null)
      return mockError(request, MESSAGES.required, 400, 'healthStandard')
    if (data.pensionStandard == null)
      return mockError(request, MESSAGES.required, 400, 'pensionStandard')
  }
  return undefined
}

function salaryValues(data: SalaryFormValues, currency: string) {
  return {
    startMonth: data.startMonth,
    baseSalary: data.baseSalary,
    currency,
    allowances: data.allowances.map((a) => ({ ...a, name: a.name.trim() })),
    includedHours: data.includedHours == null ? null : Number(data.includedHours).toFixed(2),
    fixedOvertimePay: data.fixedOvertimePay ?? null,
    managerial: !!data.managerial,
    socialInsurance: data.socialInsurance,
    healthStandard: data.socialInsurance ? (data.healthStandard ?? null) : null,
    pensionStandard: data.socialInsurance ? (data.pensionStandard ?? null) : null,
    employmentInsurance: data.employmentInsurance,
    taxColumn: data.taxColumn,
    dependents: data.dependents,
    note: data.note ?? null,
  }
}

/** 給与一覧（与后台 SalaryService.overview 相同：対象月に在籍している正社員・契約社員、社員番号順） */
function overview(params: URLSearchParams) {
  const month = params.get('month') || currentMonth()
  const keyword = params.get('keyword')?.trim().toLowerCase()
  const deptId = params.get('deptId')
  const type = params.get('type')
  const depts = deptId ? selfAndDescendants(deptId) : null
  const first = `${month}-01`
  const last = `${month}-31`
  const rows = db.employees
    .filter((e) => employed(e.type) && (!type || e.type === type))
    .filter((e) => (!e.hireDate || e.hireDate <= last) && (!e.retireDate || e.retireDate >= first))
    .filter(
      (e) =>
        !keyword || [e.code, e.name, e.nameKana].some((v) => v?.toLowerCase().includes(keyword)),
    )
    .filter((e) => !depts || depts.has(e.deptId ?? ''))
    .sort((a, b) => a.code.localeCompare(b.code))
  const page = Number(params.get('page') ?? 1)
  const pageSize = Number(params.get('pageSize') ?? 10)
  const year = fiscalYearOf(month)
  const list: SalaryListRow[] = rows.slice((page - 1) * pageSize, page * pageSize).map((e) => {
    const s = salariesOf(e.id).find((x) => x.startMonth <= month)
    const t = db.residentTaxes.find((x) => x.employeeId === e.id && x.fiscalYear === year)
    const residentTax = t ? (month.endsWith('-06') ? t.juneAmount : t.monthlyAmount) : null
    return {
      employeeId: e.id,
      code: e.code,
      name: e.name,
      type: e.type,
      deptId: e.deptId ?? null,
      salaryId: s?.id ?? null,
      startMonth: s?.startMonth ?? null,
      baseSalary: s?.baseSalary ?? null,
      allowanceTotal: s?.allowanceTotal ?? null,
      includedHours: s?.includedHours ?? null,
      fixedOvertimePay: s?.fixedOvertimePay ?? null,
      monthlyTotal: s?.monthlyTotal ?? null,
      healthStandard: s?.healthStandard ?? null,
      pensionStandard: s?.pensionStandard ?? null,
      taxColumn: s?.taxColumn ?? null,
      dependents: s?.dependents ?? null,
      residentTax,
      currency: s?.currency ?? t?.currency ?? null,
    }
  })
  return { list, total: rows.length, page, pageSize }
}

export const salaryHandlers = [
  http.get(`${API}/salaries`, ({ request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    return HttpResponse.json(overview(new URL(request.url).searchParams))
  }),

  // 給与設定（参照 payroll:view、編集 payroll:edit）
  http.get(`${API}/employees/:employeeId/salaries`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    const employee = db.employees.find((e) => e.id === params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    return HttpResponse.json(salariesOf(employee.id))
  }),
  http.post(`${API}/employees/:employeeId/salaries`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    await delay(100)
    const employee = db.employees.find((e) => e.id === params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    if (!employed(employee.type)) return mockError(request, MESSAGES.salaryNotEligible, 400)
    const data = (await request.json()) as SalaryFormValues
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = validate(request, data, currency)
    if (invalid) return invalid
    if (db.salaries.some((s) => s.employeeId === employee.id && s.startMonth === data.startMonth))
      return mockError(request, MESSAGES.salaryExists, 409, 'startMonth')
    const salary: MockSalary = {
      id: `sal-new-${db.nextId++}`,
      employeeId: employee.id,
      ...salaryValues(data, currency),
      version: 0,
      ...system.created(request),
    }
    db.salaries.push(salary)
    system.audit(request, {
      action: 'salary.create',
      targetType: 'salary',
      targetId: salary.id,
      after: salary,
    })
    return HttpResponse.json(
      salariesOf(employee.id).find((s) => s.id === salary.id),
      { status: 201 },
    )
  }),
  http.put(`${API}/employees/:employeeId/salaries/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    await delay(100)
    const before = db.salaries.find((s) => s.id === params.id && s.employeeId === params.employeeId)
    if (!before) return mockError(request, MESSAGES.salaryNotFound, 404)
    const data = (await request.json()) as SalaryFormValues
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const invalid = validate(request, data, currency)
    if (invalid) return invalid
    if (
      db.salaries.some(
        (s) =>
          s.employeeId === before.employeeId &&
          s.startMonth === data.startMonth &&
          s.id !== before.id,
      )
    )
      return mockError(request, MESSAGES.salaryExists, 409, 'startMonth')
    const after: MockSalary = {
      ...before,
      ...salaryValues(data, currency),
      version: before.version + 1,
      ...system.touched(request),
    }
    db.salaries = db.salaries.map((s) => (s.id === before.id ? after : s))
    system.audit(request, {
      action: 'salary.update',
      targetType: 'salary',
      targetId: after.id,
      before,
      after,
    })
    return HttpResponse.json(salariesOf(after.employeeId).find((s) => s.id === after.id))
  }),
  http.delete(`${API}/employees/:employeeId/salaries/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    const before = db.salaries.find((s) => s.id === params.id && s.employeeId === params.employeeId)
    if (!before) return mockError(request, MESSAGES.salaryNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.salaries = db.salaries.filter((s) => s.id !== before.id)
    system.audit(request, {
      action: 'salary.delete',
      targetType: 'salary',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),

  // 住民税
  http.get(`${API}/employees/:employeeId/resident-taxes`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:view')
    if (denied) return denied
    const employee = db.employees.find((e) => e.id === params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    return HttpResponse.json(
      db.residentTaxes
        .filter((t) => t.employeeId === employee.id)
        .sort((a, b) => b.fiscalYear - a.fiscalYear)
        .map(toResidentTax),
    )
  }),
  http.post(`${API}/employees/:employeeId/resident-taxes`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    await delay(100)
    const employee = db.employees.find((e) => e.id === params.employeeId)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    if (!employed(employee.type)) return mockError(request, MESSAGES.salaryNotEligible, 400)
    const data = (await request.json()) as ResidentTaxFormValues
    if (
      db.residentTaxes.some((t) => t.employeeId === employee.id && t.fiscalYear === data.fiscalYear)
    )
      return mockError(request, MESSAGES.residentTaxExists, 409, 'fiscalYear')
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const scale =
      checkAmountScale(request, data.juneAmount, currency) ??
      checkAmountScale(request, data.monthlyAmount, currency)
    if (scale) return scale
    const tax: MockResidentTax = {
      id: `rt-new-${db.nextId++}`,
      employeeId: employee.id,
      fiscalYear: data.fiscalYear,
      juneAmount: data.juneAmount,
      monthlyAmount: data.monthlyAmount,
      currency,
      note: data.note ?? null,
      version: 0,
      ...system.created(request),
    }
    db.residentTaxes.push(tax)
    system.audit(request, {
      action: 'residentTax.create',
      targetType: 'residentTax',
      targetId: tax.id,
      after: tax,
    })
    return HttpResponse.json(toResidentTax(tax), { status: 201 })
  }),
  http.put(`${API}/employees/:employeeId/resident-taxes/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    await delay(100)
    const before = db.residentTaxes.find(
      (t) => t.id === params.id && t.employeeId === params.employeeId,
    )
    if (!before) return mockError(request, MESSAGES.residentTaxNotFound, 404)
    const data = (await request.json()) as ResidentTaxFormValues
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    if (
      db.residentTaxes.some(
        (t) =>
          t.employeeId === before.employeeId &&
          t.fiscalYear === data.fiscalYear &&
          t.id !== before.id,
      )
    )
      return mockError(request, MESSAGES.residentTaxExists, 409, 'fiscalYear')
    const currency = system.resolveCurrency(request, data.currency)
    if (currency instanceof Response) return currency
    const scale =
      checkAmountScale(request, data.juneAmount, currency) ??
      checkAmountScale(request, data.monthlyAmount, currency)
    if (scale) return scale
    const after: MockResidentTax = {
      ...before,
      fiscalYear: data.fiscalYear,
      juneAmount: data.juneAmount,
      monthlyAmount: data.monthlyAmount,
      currency,
      note: data.note ?? null,
      version: before.version + 1,
      ...system.touched(request),
    }
    db.residentTaxes = db.residentTaxes.map((t) => (t.id === before.id ? after : t))
    system.audit(request, {
      action: 'residentTax.update',
      targetType: 'residentTax',
      targetId: after.id,
      before,
      after,
    })
    return HttpResponse.json(toResidentTax(after))
  }),
  http.delete(`${API}/employees/:employeeId/resident-taxes/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'payroll:edit')
    if (denied) return denied
    const before = db.residentTaxes.find(
      (t) => t.id === params.id && t.employeeId === params.employeeId,
    )
    if (!before) return mockError(request, MESSAGES.residentTaxNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.residentTaxes = db.residentTaxes.filter((t) => t.id !== before.id)
    system.audit(request, {
      action: 'residentTax.delete',
      targetType: 'residentTax',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
]
