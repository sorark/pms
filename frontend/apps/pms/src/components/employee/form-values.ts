import type { Employee, EmployeeFormInput } from '@/types/employee'

/** 编辑：表单初始值取自社員 */
export function toFormValues(e: Employee): EmployeeFormInput {
  return {
    code: e.code,
    type: e.type,
    name: e.name,
    nameKana: e.nameKana,
    nameRomaji: e.nameRomaji ?? '',
    gender: e.gender ?? '',
    birthDate: e.birthDate ?? '',
    deptId: e.deptId ?? '',
    positionId: e.positionId ?? '',
    partnerId: e.partnerId ?? '',
    hireDate: e.hireDate,
    retireDate: e.retireDate ?? '',
    email: e.email ?? '',
    phone: e.phone ?? '',
    postalCode: e.postalCode ?? '',
    address: e.address ?? '',
    nearestStation: e.nearestStation ?? '',
    userId: e.userId ?? '',
    note: e.note ?? '',
    version: e.version,
    createAccount: false,
    // 还没有账号时可在编辑中创建：用户名默认取公司邮箱的 @ 前部分，没有时用社員コード
    account: {
      username: e.email?.split('@')[0] ?? e.code.toLowerCase(),
      password: '',
      roleIds: [],
    },
  }
}

/** 新建：表单初始值（可指定部署，如从一览按部署筛选后新建） */
export function emptyFormValues(deptId?: string): EmployeeFormInput {
  return {
    code: '',
    type: 'regular',
    name: '',
    nameKana: '',
    nameRomaji: '',
    gender: '',
    birthDate: '',
    deptId: deptId ?? '',
    positionId: '',
    partnerId: '',
    hireDate: '',
    retireDate: '',
    email: '',
    phone: '',
    postalCode: '',
    address: '',
    nearestStation: '',
    userId: '',
    note: '',
    createAccount: false,
    account: { username: '', password: '', roleIds: [] },
  }
}
