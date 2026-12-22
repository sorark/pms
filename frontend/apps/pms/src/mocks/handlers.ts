import { delay, http, HttpResponse } from 'msw'
import type { AuditFields } from '@sorark/raku/core'
import { checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import type { BankAccountChangeValues, BankAccountFormValues } from '@/types/bank-account'
import type { Dept, DeptFormValues } from '@/types/dept'
import type {
  Employee,
  EmployeeAccountValues,
  EmployeeFormValues,
  MyContactValues,
  MyEmployee,
  ProfileChangeValues,
} from '@/types/employee'
import type { Position, PositionFormValues } from '@/types/position'
import { bankSnapshot, db, employeeStatus, profileSnapshot, sameValues, system } from '@/mocks/db'
import { MESSAGES } from '@/mocks/messages'
import { roleRuleHandlers } from '@/mocks/role-rule-handlers'
import { bankHandlers, bankNames } from '@/mocks/bank-handlers'
import { partnerHandlers } from '@/mocks/partner-handlers'
import { orderHandlers } from '@/mocks/order-handlers'
import { costRateHandlers } from '@/mocks/cost-rate-handlers'
import { priorPaymentHandlers } from '@/mocks/prior-payment-handlers'
import { salaryHandlers } from '@/mocks/salary-handlers'
import { payrollHandlers } from '@/mocks/payroll-handlers'
import { projectHandlers } from '@/mocks/project-handlers'
import { purchaseHandlers } from '@/mocks/purchase-handlers'
import { supplierBillHandlers } from '@/mocks/supplier-bill-handlers'
import { supplierPaymentHandlers } from '@/mocks/supplier-payment-handlers'
import { deliveryHandlers } from '@/mocks/delivery-handlers'
import { invoiceHandlers } from '@/mocks/invoice-handlers'
import { paymentHandlers } from '@/mocks/payment-handlers'
import { profitHandlers } from '@/mocks/profit-handlers'
import { receivableHandlers } from '@/mocks/receivable-handlers'
import { worktimeHandlers } from '@/mocks/worktime-handlers'
import { yearEndHandlers } from '@/mocks/year-end-handlers'
import { attendanceHandlers } from '@/mocks/attendance-handlers'
import { dashboardHandlers } from '@/mocks/dashboard-handlers'
import { expenseHandlers } from '@/mocks/expense-handlers'

const API = '*/api'

const sameCode = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
const newId = (prefix: string) => `${prefix}-new-${db.nextId++}`

/** 部署自身及所有下位部署 */
function selfAndDescendants(id: string) {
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

const usernameOf = (userId?: string | null) =>
  (userId && system.state.users.find((u) => u.id === userId)?.username) || null

const internalType = (type: string) => type === 'regular' || type === 'contract'
/** 所属会社のコード・名称（与后台 EmployeeResponse 相同） */
const partnerOf = (id?: string | null) => {
  const p = id ? db.partners.find((x) => x.id === id) : undefined
  return { partnerCode: p?.code ?? null, partnerName: p?.name ?? null }
}

/** 与后台 EmployeeService.validate 相同的业务检查 */
function validateEmployee(request: Request, data: EmployeeFormValues, id?: string) {
  // 所属会社は変更した場合だけ協力会社かどうかを確認する
  const current = id ? db.employees.find((e) => e.id === id)?.partnerId : null
  if (data.partnerId && !internalType(data.type) && data.partnerId !== current) {
    const partner = db.partners.find((p) => p.id === data.partnerId)
    if (!partner) return mockError(request, MESSAGES.partnerNotFound, 400, 'partnerId')
    if (!partner.supplier) return mockError(request, MESSAGES.partnerNotSupplier, 400, 'partnerId')
  }
  if (data.retireDate && data.retireDate < data.hireDate)
    return mockError(request, MESSAGES.retireBeforeHire, 400, 'retireDate')
  const others = db.employees.filter((e) => e.id !== id)
  if (others.some((e) => sameCode(e.code, data.code)))
    return mockError(request, MESSAGES.codeExists, 409, 'code')
  if (data.email && others.some((e) => e.email && sameCode(e.email, data.email!)))
    return mockError(request, MESSAGES.emailExists, 409, 'email')
  if (data.deptId && !db.depts.some((d) => d.id === data.deptId))
    return mockError(request, MESSAGES.deptNotFound, 400, 'deptId')
  if (data.positionId && !db.positions.some((p) => p.id === data.positionId))
    return mockError(request, MESSAGES.positionNotFound, 400, 'positionId')
  if (data.userId && others.some((e) => e.userId === data.userId))
    return mockError(request, MESSAGES.userLinked, 409, 'userId')
  return null
}

/**
 * 与后台 EmployeeService.createUser 相同：姓名、邮箱、电话取自社員。
 * 错误时返回响应（字段名加 prefix，新建社員时为 account.）
 */
function createUser(
  request: Request,
  data: { username: string; roleIds: string[] },
  from: { name: string; email?: string | null; phone?: string | null },
  prefix = '',
) {
  if (system.state.users.some((u) => sameCode(u.username, data.username)))
    return { error: mockError(request, MESSAGES.usernameExists, 409, `${prefix}username`) }
  const user = {
    id: `u-${data.username}`,
    username: data.username,
    // 密码由本人通过设置密码链接设置
    password: null,
    passwordSet: false,
    name: from.name,
    email: from.email ?? null,
    phone: from.phone ?? null,
    roleIds: data.roleIds,
    autoRoles: [],
    status: 'active' as const,
    locked: false,
    lastLoginAt: null,
    version: 0,
    ...system.created(request),
  }
  system.state.users.push(user)
  return { user }
}

function toEmployee(
  input: EmployeeFormValues,
): Omit<Employee, 'id' | 'version' | keyof AuditFields> {
  const { account: _account, ...data } = input
  return {
    ...data,
    nameRomaji: data.nameRomaji ?? null,
    gender: data.gender ?? null,
    birthDate: data.birthDate ?? null,
    deptId: data.deptId ?? null,
    positionId: data.positionId ?? null,
    // 正社員・契約社員は自社所属（与后台 EmployeeRequest.normalized 相同）
    partnerId: internalType(data.type) ? null : (data.partnerId ?? null),
    ...partnerOf(internalType(data.type) ? null : data.partnerId),
    retireDate: data.retireDate ?? null,
    email: data.email ?? null,
    phone: data.phone ?? null,
    postalCode: data.postalCode ?? null,
    address: data.address ?? null,
    nearestStation: data.nearestStation ?? null,
    userId: data.userId ?? null,
    note: data.note ?? null,
    status: employeeStatus(data.retireDate),
    username: usernameOf(data.userId),
  }
}

export const handlers = [
  // 登录、用户、角色等（框架）
  ...system.handlers,

  // AI 条件的写法（mock 没有数据库，一览不按 AI 条件过滤）
  http.get(`${API}/ai-conditions/:view`, ({ request, params }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    return HttpResponse.json({
      description: `SQL boolean expression on the view ${String(params.view)}`,
    })
  }),

  // ---------- 部署 ----------
  http.get(`${API}/depts`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    return HttpResponse.json(
      [...db.depts].sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code)),
    )
  }),
  http.post(`${API}/depts`, async ({ request }) => {
    const denied = system.authorize(request, 'dept:edit')
    if (denied) return denied
    const data = (await request.json()) as DeptFormValues
    if (data.parentId && !db.depts.some((d) => d.id === data.parentId))
      return mockError(request, MESSAGES.deptNotFound, 400, 'parentId')
    if (db.depts.some((d) => sameCode(d.code, data.code)))
      return mockError(request, MESSAGES.codeExists, 409, 'code')
    const dept: Dept = {
      ...data,
      parentId: data.parentId ?? null,
      id: newId('d'),
      version: 0,
      ...system.created(request),
    }
    db.depts.push(dept)
    system.audit(request, {
      action: 'dept.create',
      targetType: 'dept',
      targetId: dept.id,
      after: dept,
    })
    return HttpResponse.json(dept, { status: 201 })
  }),
  http.put(`${API}/depts/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'dept:edit')
    if (denied) return denied
    const data = (await request.json()) as DeptFormValues
    const idx = db.depts.findIndex((d) => d.id === params.id)
    if (idx < 0) return mockError(request, MESSAGES.deptNotFound, 404)
    const before = db.depts[idx]
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    if (data.parentId) {
      if (!db.depts.some((d) => d.id === data.parentId))
        return mockError(request, MESSAGES.deptNotFound, 400, 'parentId')
      if (selfAndDescendants(before.id).has(data.parentId))
        return mockError(request, MESSAGES.deptParentInvalid, 400, 'parentId')
    }
    if (db.depts.some((d) => d.id !== before.id && sameCode(d.code, data.code)))
      return mockError(request, MESSAGES.codeExists, 409, 'code')
    db.depts[idx] = {
      ...before,
      ...data,
      parentId: data.parentId ?? null,
      version: before.version + 1,
      ...system.touched(request),
    }
    system.audit(request, {
      action: 'dept.update',
      targetType: 'dept',
      targetId: before.id,
      before,
      after: db.depts[idx],
    })
    return HttpResponse.json(db.depts[idx])
  }),
  http.delete(`${API}/depts/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'dept:edit')
    if (denied) return denied
    const before = db.depts.find((d) => d.id === params.id)
    if (!before) return mockError(request, MESSAGES.deptNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    if (db.depts.some((d) => d.parentId === before.id))
      return mockError(request, MESSAGES.deptHasChildren, 409)
    if (db.employees.some((e) => e.deptId === before.id))
      return mockError(request, MESSAGES.deptHasEmployees, 409)
    if (db.roleRules.some((r) => r.deptId === before.id))
      return mockError(request, MESSAGES.deptInRoleRule, 409)
    if (db.orders.some((o) => o.deptId === before.id))
      return mockError(request, MESSAGES.deptHasOrders, 409)
    if (db.projects.some((p) => p.deptId === before.id))
      return mockError(request, MESSAGES.deptHasProjects, 409)
    if (db.purchases.some((o) => o.deptId === before.id))
      return mockError(request, MESSAGES.deptHasPurchases, 409)
    db.depts = db.depts.filter((d) => d.id !== before.id)
    system.audit(request, {
      action: 'dept.delete',
      targetType: 'dept',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),

  // ---------- 役職 ----------
  http.get(`${API}/positions`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    return HttpResponse.json(
      [...db.positions].sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code)),
    )
  }),
  http.post(`${API}/positions`, async ({ request }) => {
    const denied = system.authorize(request, 'position:edit')
    if (denied) return denied
    const data = (await request.json()) as PositionFormValues
    if (db.positions.some((p) => sameCode(p.code, data.code)))
      return mockError(request, MESSAGES.codeExists, 409, 'code')
    const position: Position = { ...data, id: newId('p'), version: 0, ...system.created(request) }
    db.positions.push(position)
    system.audit(request, {
      action: 'position.create',
      targetType: 'position',
      targetId: position.id,
      after: position,
    })
    return HttpResponse.json(position, { status: 201 })
  }),
  http.put(`${API}/positions/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'position:edit')
    if (denied) return denied
    const data = (await request.json()) as PositionFormValues
    const idx = db.positions.findIndex((p) => p.id === params.id)
    if (idx < 0) return mockError(request, MESSAGES.positionNotFound, 404)
    const before = db.positions[idx]
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    if (db.positions.some((p) => p.id !== before.id && sameCode(p.code, data.code)))
      return mockError(request, MESSAGES.codeExists, 409, 'code')
    db.positions[idx] = {
      ...before,
      ...data,
      version: before.version + 1,
      ...system.touched(request),
    }
    system.audit(request, {
      action: 'position.update',
      targetType: 'position',
      targetId: before.id,
      before,
      after: db.positions[idx],
    })
    return HttpResponse.json(db.positions[idx])
  }),
  http.delete(`${API}/positions/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'position:edit')
    if (denied) return denied
    const before = db.positions.find((p) => p.id === params.id)
    if (!before) return mockError(request, MESSAGES.positionNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    if (db.employees.some((e) => e.positionId === before.id))
      return mockError(request, MESSAGES.positionInUse, 409)
    if (db.roleRules.some((r) => r.positionId === before.id))
      return mockError(request, MESSAGES.positionInRoleRule, 409)
    db.positions = db.positions.filter((p) => p.id !== before.id)
    system.audit(request, {
      action: 'position.delete',
      targetType: 'position',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),

  ...roleRuleHandlers,
  ...bankHandlers,
  ...partnerHandlers,
  ...projectHandlers,
  ...costRateHandlers,
  ...salaryHandlers,
  ...priorPaymentHandlers,
  ...payrollHandlers,
  ...orderHandlers,
  ...purchaseHandlers,
  ...supplierBillHandlers,
  ...supplierPaymentHandlers,
  ...deliveryHandlers,
  ...receivableHandlers,
  ...profitHandlers,
  ...invoiceHandlers,
  ...paymentHandlers,
  ...worktimeHandlers,
  ...yearEndHandlers,
  ...attendanceHandlers,
  ...expenseHandlers,
  ...dashboardHandlers,

  // ---------- 社員 ----------
  http.get(`${API}/employees`, async ({ request }) => {
    const denied = system.authorize(request, 'employee:view')
    if (denied) return denied
    await delay(200)
    const url = new URL(request.url)
    const q = (name: string) => url.searchParams.get(name) || undefined
    const page = Number(q('page') ?? 1)
    const pageSize = Number(q('pageSize') ?? 10)
    const keyword = q('keyword')?.toLowerCase()
    const type = q('type')
    const deptId = q('deptId')
    const positionId = q('positionId')
    const partnerId = q('partnerId')
    const status = q('status')
    const depts = deptId ? selfAndDescendants(deptId) : null
    // 在籍状态按今天重新计算（与后台一致）
    let list = db.employees
      .map((e) => ({
        ...e,
        status: employeeStatus(e.retireDate),
        ...partnerOf(e.partnerId),
      }))
      .filter(
        (e) =>
          (!keyword ||
            [e.code, e.name, e.nameKana, e.nameRomaji ?? '', e.email ?? ''].some((v) =>
              v.toLowerCase().includes(keyword),
            )) &&
          (!type || e.type === type) &&
          (!depts || (e.deptId && depts.has(e.deptId))) &&
          (!positionId || e.positionId === positionId) &&
          (!partnerId || e.partnerId === partnerId) &&
          (!status || e.status === status),
      )
    const [field, dir] = (q('sort') ?? 'code.asc').split('.') as [keyof Employee, string]
    list = [...list].sort((a, b) => {
      const x = String(a[field] ?? '')
      const y = String(b[field] ?? '')
      return (x > y ? 1 : x < y ? -1 : a.id.localeCompare(b.id)) * (dir === 'desc' ? -1 : 1)
    })
    return HttpResponse.json({
      list: list.slice((page - 1) * pageSize, page * pageSize),
      total: list.length,
      page,
      pageSize,
    })
  }),
  http.get(`${API}/employees/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'employee:view')
    if (denied) return denied
    const employee = db.employees.find((e) => e.id === params.id)
    return employee
      ? HttpResponse.json({ ...employee, ...partnerOf(employee.partnerId) })
      : mockError(request, MESSAGES.employeeNotFound, 404)
  }),
  http.post(`${API}/employees`, async ({ request }) => {
    const denied = system.authorize(request, 'employee:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as EmployeeFormValues
    const invalid = validateEmployee(request, data)
    if (invalid) return invalid
    let account: { id: string; username: string } | undefined
    if (data.account) {
      // 同时创建登录账号：需要用户编辑权限
      const forbidden = system.authorize(request, 'system:user:edit')
      if (forbidden) return forbidden
      const created = createUser(request, data.account, data, 'account.')
      if (created.error) return created.error
      account = created.user
    }
    const employee: Employee = {
      ...toEmployee(data),
      ...(account && { userId: account.id, username: account.username }),
      id: newId('e'),
      version: 0,
      ...system.created(request),
    }
    db.employees.push(employee)
    system.audit(request, {
      action: 'employee.create',
      targetType: 'employee',
      targetId: employee.id,
      after: employee,
    })
    return HttpResponse.json(employee, { status: 201 })
  }),
  http.put(`${API}/employees/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'employee:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as EmployeeFormValues
    const idx = db.employees.findIndex((e) => e.id === params.id)
    if (idx < 0) return mockError(request, MESSAGES.employeeNotFound, 404)
    const before = db.employees[idx]
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const invalid = validateEmployee(request, data, before.id)
    if (invalid) return invalid
    // 还没有账号时可在编辑中创建（与后台相同）
    let account: { id: string; username: string } | undefined
    if (data.account) {
      const forbidden = system.authorize(request, 'system:user:edit')
      if (forbidden) return forbidden
      if (before.userId) return mockError(request, MESSAGES.accountExists, 409)
      const created = createUser(request, data.account, data, 'account.')
      if (created.error) return created.error
      account = created.user
    }
    db.employees[idx] = {
      ...before,
      ...toEmployee(data),
      ...(account && { userId: account.id, username: account.username }),
      version: before.version + 1,
      ...system.touched(request),
    }
    system.audit(request, {
      action: 'employee.update',
      targetType: 'employee',
      targetId: before.id,
      before,
      after: db.employees[idx],
    })
    return HttpResponse.json(db.employees[idx])
  }),
  http.post(`${API}/employees/:id/account`, async ({ params, request }) => {
    const denied =
      system.authorize(request, 'employee:edit') ?? system.authorize(request, 'system:user:edit')
    if (denied) return denied
    const data = (await request.json()) as EmployeeAccountValues
    const idx = db.employees.findIndex((e) => e.id === params.id)
    if (idx < 0) return mockError(request, MESSAGES.employeeNotFound, 404)
    const before = db.employees[idx]
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    if (before.userId) return mockError(request, MESSAGES.accountExists, 409)
    // 与后台相同：姓名、邮箱、电话取自社員
    const { user, error } = createUser(request, data, before)
    if (error) return error
    db.employees[idx] = {
      ...before,
      userId: user.id,
      username: user.username,
      version: before.version + 1,
      ...system.touched(request),
    }
    system.audit(request, {
      action: 'employee.createAccount',
      targetType: 'employee',
      targetId: before.id,
      before,
      after: db.employees[idx],
    })
    return HttpResponse.json(db.employees[idx])
  }),
  http.delete(`${API}/employees/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'employee:edit')
    if (denied) return denied
    const before = db.employees.find((e) => e.id === params.id)
    if (!before) return mockError(request, MESSAGES.employeeNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.employees = db.employees.filter((e) => e.id !== before.id)
    system.audit(request, {
      action: 'employee.delete',
      targetType: 'employee',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
  // ---------- 振込口座（权限 employee:bank；变更后通知本人） ----------
  http.get(`${API}/employees/:id/bank-account`, ({ params, request }) => {
    const denied = system.authorize(request, 'employee:bank')
    if (denied) return denied
    if (!db.employees.some((e) => e.id === params.id))
      return mockError(request, MESSAGES.employeeNotFound, 404)
    const account = db.bankAccounts.find((a) => a.employeeId === params.id)
    return account ? HttpResponse.json(account) : new HttpResponse(null, { status: 204 })
  }),
  http.put(`${API}/employees/:id/bank-account`, async ({ params, request }) => {
    const denied = system.authorize(request, 'employee:bank')
    if (denied) return denied
    await delay(200)
    const employee = db.employees.find((e) => e.id === params.id)
    if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
    // 振込口座は正社員・契約社員だけ（与后台相同）
    if (!internalType(employee.type))
      return mockError(request, MESSAGES.bankAccountNotEligible, 400)
    const data = (await request.json()) as BankAccountFormValues
    const names = bankNames(request, data.bankCode, data.branchCode)
    if (names instanceof Response) return names
    const idx = db.bankAccounts.findIndex((a) => a.employeeId === employee.id)
    const before = idx < 0 ? undefined : db.bankAccounts[idx]
    // 登録（version なし）・変更（version あり）。食い違いは 409（与后台相同）
    if (!before !== (data.version == null)) {
      return checkVersion(request, { version: -1 }, { version: data.version ?? -2 })!
    }
    if (before) {
      const conflict = checkVersion(request, before, data)
      if (conflict) return conflict
    }
    const account = {
      ...(before ?? { id: newId('ba'), employeeId: employee.id, ...system.created(request) }),
      ...data,
      ...names,
      accountNumber: data.accountNumber.padStart(7, '0'),
      version: before ? before.version + 1 : 0,
      ...system.touched(request),
    }
    if (before) db.bankAccounts[idx] = account
    else db.bankAccounts.push(account)
    notifyBankAccount(request, employee, before ? 'changed' : 'registered')
    return HttpResponse.json(account)
  }),
  http.delete(`${API}/employees/:id/bank-account`, ({ params, request }) => {
    const denied = system.authorize(request, 'employee:bank')
    if (denied) return denied
    const employee = db.employees.find((e) => e.id === params.id)
    const account = db.bankAccounts.find((a) => a.employeeId === params.id)
    if (!employee || !account) return mockError(request, MESSAGES.bankAccountNotFound, 404)
    const conflict = checkVersion(request, account, versionParam(request))
    if (conflict) return conflict
    db.bankAccounts = db.bankAccounts.filter((a) => a !== account)
    notifyBankAccount(request, employee, 'deleted')
    return new HttpResponse(null, { status: 204 })
  }),
  // ---------- マイページ（登录即可；本人的社員信息） ----------
  http.get(`${API}/me/employee`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const employee = myEmployee(request)
    if (!employee) return mockError(request, MESSAGES.myEmployeeNotFound, 404)
    return HttpResponse.json(toMyEmployee(employee))
  }),
  http.put(`${API}/me/employee/contact`, async ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    await delay(200)
    const before = myEmployee(request)
    if (!before) return mockError(request, MESSAGES.myEmployeeNotFound, 404)
    const data = (await request.json()) as MyContactValues
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const contact = {
      phone: data.phone ?? null,
      postalCode: data.postalCode ?? null,
      address: data.address ?? null,
      nearestStation: data.nearestStation ?? null,
    }
    const changed = (Object.keys(contact) as (keyof typeof contact)[]).some(
      (k) => (before[k] ?? null) !== contact[k],
    )
    const employee: Employee = {
      ...before,
      ...contact,
      version: before.version + 1,
      ...system.touched(request),
    }
    db.employees = db.employees.map((e) => (e.id === before.id ? employee : e))
    system.audit(request, {
      action: 'employee.contact.update',
      targetType: 'employee',
      targetId: employee.id,
      before,
      after: employee,
    })
    // 有社員编辑权限的人（没有时为超级管理员），本人除外（与后台 MyEmployeeService 相同）
    if (changed) {
      const name = employee.name
      system.notify(request, system.permissionRecipients('employee:edit', [employee.userId!]), {
        type: 'employee.contactChanged',
        title: {
          'zh-CN': `${name} 修改了联系方式`,
          ja: `${name} さんが連絡先を変更しました`,
          en: `${name} updated their contact information`,
        },
        link: `/employees/${employee.id}`,
      })
    }
    return HttpResponse.json(toMyEmployee(employee))
  }),
  // 社員情報変更申請（与后台 MyEmployeeController 一致；承認後の反映は db.ts の approvalTypes）
  http.post(`${API}/me/profile-requests`, async ({ request }) => {
    const prepared = await profileRequest(request)
    if (prepared instanceof Response) return prepared
    return system.submitApproval(request, 'employee.profile', prepared)
  }),
  http.put(`${API}/me/profile-requests/:id`, async ({ params, request }) => {
    const prepared = await profileRequest(request)
    if (prepared instanceof Response) return prepared
    const { version } = versionParam(request)
    return system.resubmitApproval(request, String(params.id), version ?? undefined, prepared)
  }),
  http.post(`${API}/me/bank-account-requests`, async ({ request }) => {
    const prepared = await bankAccountRequest(request)
    if (prepared instanceof Response) return prepared
    return system.submitApproval(request, 'employee.bankAccount', prepared)
  }),
  http.put(`${API}/me/bank-account-requests/:id`, async ({ params, request }) => {
    const prepared = await bankAccountRequest(request)
    if (prepared instanceof Response) return prepared
    const { version } = versionParam(request)
    return system.resubmitApproval(request, String(params.id), version ?? undefined, prepared)
  }),
  http.get(`${API}/me/bank-account`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const employee = myEmployee(request)
    if (!employee) return mockError(request, MESSAGES.myEmployeeNotFound, 404)
    const account = db.bankAccounts.find((a) => a.employeeId === employee.id)
    return account ? HttpResponse.json(account) : new HttpResponse(null, { status: 204 })
  }),
]

/** 口座が変わったことを本人（ログインユーザー）に通知（与后台 BankAccountService 相同） */
function notifyBankAccount(
  request: Request,
  employee: Employee,
  action: 'registered' | 'changed' | 'deleted',
) {
  if (!employee.userId) return
  const actor = system.currentUser(request)?.name ?? ''
  const verb = {
    registered: { 'zh-CN': '登记', ja: '登録', en: 'registered' },
    changed: { 'zh-CN': '修改', ja: '変更', en: 'changed' },
    deleted: { 'zh-CN': '删除', ja: '削除', en: 'deleted' },
  }[action]
  system.notify(request, [employee.userId], {
    type: `employee.bankAccount.${action}`,
    title: {
      'zh-CN': `${actor} ${verb['zh-CN']}了你的振込口座。如有疑问请联系管理员。`,
      ja: `${actor} さんがあなたの振込口座を${verb.ja}しました。心当たりがない場合は管理者に連絡してください。`,
      en: `${actor} ${verb.en} your bank account for payments. Contact the administrator if this is unexpected.`,
    },
  })
}

/** 登录用户本人的社員 */
const myEmployee = (request: Request) => {
  const userId = system.currentUser(request)?.id
  return userId ? db.employees.find((e) => e.userId === userId) : undefined
}

function toMyEmployee(e: Employee): MyEmployee {
  return {
    id: e.id,
    code: e.code,
    type: e.type,
    name: e.name,
    nameKana: e.nameKana,
    nameRomaji: e.nameRomaji,
    gender: e.gender,
    birthDate: e.birthDate,
    deptName: db.depts.find((d) => d.id === e.deptId)?.name ?? null,
    positionName: db.positions.find((p) => p.id === e.positionId)?.name ?? null,
    ...partnerOf(e.partnerId),
    hireDate: e.hireDate,
    retireDate: e.retireDate,
    status: employeeStatus(e.retireDate),
    email: e.email,
    phone: e.phone,
    postalCode: e.postalCode,
    address: e.address,
    nearestStation: e.nearestStation,
    version: e.version,
    updatedAt: e.updatedAt,
  }
}

/** 氏名等変更申請の内容（変更がない場合は 400） */
async function profileRequest(request: Request) {
  const denied = system.authorize(request)
  if (denied) return denied
  const employee = myEmployee(request)
  if (!employee) return mockError(request, MESSAGES.myEmployeeNotFound, 404)
  const body = (await request.json()) as ProfileChangeValues
  const payload = { employeeId: employee.id, ...body, reason: body.reason ?? null }
  const snapshot = profileSnapshot(employee)
  if (sameValues(snapshot, payload)) return mockError(request, MESSAGES.profileUnchanged, 400)
  return {
    summary: `${employee.code} ${employee.name}`,
    payload,
    snapshot,
    subjectKey: `employee:${employee.id}`,
  }
}

/** 振込口座変更申請の内容（口座番号は 7 桁に。現在と同じ場合は 400） */
async function bankAccountRequest(request: Request) {
  const denied = system.authorize(request)
  if (denied) return denied
  const employee = myEmployee(request)
  if (!employee) return mockError(request, MESSAGES.myEmployeeNotFound, 404)
  if (!internalType(employee.type)) return mockError(request, MESSAGES.bankAccountNotEligible, 400)
  const body = (await request.json()) as BankAccountChangeValues
  const names = bankNames(request, body.bankCode, body.branchCode)
  if (names instanceof Response) return names
  const payload = {
    employeeId: employee.id,
    ...body,
    ...names,
    accountNumber: body.accountNumber.padStart(7, '0'),
    reason: body.reason ?? null,
  }
  const snapshot = bankSnapshot(db.bankAccounts.find((a) => a.employeeId === employee.id))
  if (snapshot && sameValues(snapshot, payload))
    return mockError(request, MESSAGES.bankAccountUnchanged, 400)
  return {
    summary: `${employee.code} ${employee.name}`,
    payload,
    snapshot,
    subjectKey: `employee:${employee.id}`,
  }
}
