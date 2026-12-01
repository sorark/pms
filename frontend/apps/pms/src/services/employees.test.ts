import { ApiError, useAuthStore } from '@sorark/raku/core'
import { deptsApi } from '@/services/organization'
import { employeesApi } from '@/services/employees'
import { employeeFormSchema, toKatakana, type EmployeeFormInput } from '@/types/employee'

/** mock 的 token 为 mock-token-<用户 ID>，权限由 mock 按角色计算 */
function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const input = (patch: Partial<EmployeeFormInput> = {}): EmployeeFormInput => ({
  code: 'E9001',
  type: 'regular',
  name: '新人 次郎',
  nameKana: 'しんじん じろう',
  nameRomaji: '',
  gender: '',
  birthDate: '',
  deptId: '',
  positionId: '',
  company: '',
  hireDate: '2026-04-01',
  retireDate: '',
  email: '',
  phone: '',
  postalCode: '1050011',
  address: '',
  nearestStation: '',
  userId: '',
  note: '',
  ...patch,
})

describe('社員フォーム', () => {
  it('カナは平假名・半角カナを全角カタカナに変換し、空欄は null、郵便番号はハイフン付き', () => {
    expect(toKatakana('やまだ ﾀﾛｳ')).toBe('ヤマダ タロウ')
    const v = employeeFormSchema.parse(input())
    expect(v.nameKana).toBe('シンジン ジロウ')
    expect(v.postalCode).toBe('105-0011')
    expect(v.gender).toBeNull()
    expect(v.deptId).toBeNull()
    expect(v.retireDate).toBeNull()
  })

  it('退職日が入社日より前なら退職日の下にエラー', () => {
    const r = employeeFormSchema.safeParse(input({ retireDate: '2026-03-31' }))
    expect(r.error?.issues.map((i) => [i.path.join('.'), i.message])).toEqual([
      ['retireDate', '离职日不能早于入职日'],
    ])
  })

  it('形式チェック（カナ・ローマ字・電話・郵便番号）', () => {
    const r = employeeFormSchema.safeParse(
      input({ nameKana: '山田', nameRomaji: '山田', phone: 'abc', postalCode: '12-345' }),
    )
    expect(r.error?.issues.map((i) => i.path[0])).toEqual([
      'nameKana',
      'nameRomaji',
      'phone',
      'postalCode',
    ])
  })
})

describe('社員 API（mock）', () => {
  beforeEach(() => loginAs('admin'))

  it('部署で絞り込むと下位部署も含まれ、退職者は status=retired', async () => {
    const depts = await deptsApi.list()
    const dev = depts.find((d) => d.code === 'DEV')!
    const res = await employeesApi.list({ deptId: dev.id, pageSize: 100 })
    expect(res.total).toBe(12)
    const retired = await employeesApi.list({ status: 'retired' })
    expect(retired.list.map((e) => e.code)).toEqual(['B0004', 'E0011'])
  })

  it('社員コード重複は code 項目のエラー（大文字小文字を区別しない）', async () => {
    const data = employeeFormSchema.parse(input({ code: 'e0001' }))
    await expect(employeesApi.create(data)).rejects.toMatchObject({
      status: 409,
      fieldErrors: { code: '该编码已被使用' },
    })
  })

  it('閲覧者は登録できない', async () => {
    loginAs('viewer')
    const data = employeeFormSchema.parse(input())
    await expect(employeesApi.create(data)).rejects.toBeInstanceOf(ApiError)
    await expect(employeesApi.create(data)).rejects.toMatchObject({ status: 403 })
  })
})
