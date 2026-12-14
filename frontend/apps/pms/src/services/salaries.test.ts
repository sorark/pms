import { useAuthStore } from '@sorark/raku/core'
import { residentTaxesApi, salariesApi } from '@/services/salaries'
import { residentTaxFormSchema, salaryFormSchema, type SalaryFormInput } from '@/types/salary'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const TANAKA = 'e-E0005'

const input = (patch: Partial<SalaryFormInput> = {}): SalaryFormInput => ({
  startMonth: '2027-04',
  baseSalary: '310000',
  currency: 'JPY',
  allowances: [{ name: '通勤手当', amount: '15000', taxable: false, overtimeBase: false }],
  includedHours: '',
  fixedOvertimePay: '',
  socialInsurance: true,
  healthStandard: '380000',
  pensionStandard: '380000',
  employmentInsurance: true,
  taxColumn: 'ko',
  dependents: '1',
  note: '',
  ...patch,
})

const paths = (result: { error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((i) => i.path.join('.'))

describe('給与設定フォーム', () => {
  it('固定残業は時間と金額の両方、社会保険加入なら標準報酬月額が必須、手当の小数位', () => {
    expect(paths(salaryFormSchema.safeParse(input({ includedHours: '200' })))).toEqual([
      'fixedOvertimePay',
    ])
    expect(paths(salaryFormSchema.safeParse(input({ healthStandard: '' })))).toEqual([
      'healthStandard',
    ])
    // 未加入なら標準報酬月額は不要
    expect(
      salaryFormSchema.safeParse(
        input({ socialInsurance: false, healthStandard: '', pensionStandard: '' }),
      ).success,
    ).toBe(true)
    expect(
      paths(
        salaryFormSchema.safeParse(
          input({
            allowances: [
              { name: '通勤手当', amount: '100.5', taxable: false, overtimeBase: false },
            ],
          }),
        ),
      ),
    ).toEqual(['allowances.0.amount'])
    expect(paths(salaryFormSchema.safeParse(input({ dependents: '21' })))).toEqual(['dependents'])
  })
})

describe('給与マスタ・住民税（MSW）', () => {
  it('給与設定は履歴（適用終了月・合計）、重複は 409、BP は登録できない、権限がなければ見られない', async () => {
    loginAs('hr')
    const list = await salariesApi.list(TANAKA)
    expect(list.map((s) => [s.startMonth, s.endMonth, s.monthlyTotal])).toEqual([
      ['2026-10', null, '355000'],
      ['2026-04', '2026-09', '335000'],
    ])
    expect(list[1].includedHours).toBe('200.00')
    await expect(
      salariesApi.create(TANAKA, salaryFormSchema.parse(input({ startMonth: '2026-10' }))),
    ).rejects.toMatchObject({ status: 409, fieldErrors: { startMonth: expect.any(String) } })
    const created = await salariesApi.create(TANAKA, salaryFormSchema.parse(input()))
    expect(created.monthlyTotal).toBe('325000')
    expect((await salariesApi.list(TANAKA))[1].endMonth).toBe('2027-03')
    await salariesApi.remove(TANAKA, created.id, created.version)
    await expect(
      salariesApi.create('e-B0001', salaryFormSchema.parse(input())),
    ).rejects.toMatchObject({ status: 400 })
    loginAs('bucho')
    await expect(salariesApi.list(TANAKA)).rejects.toMatchObject({ status: 403 })
    await expect(salariesApi.overview({})).rejects.toMatchObject({ status: 403 })
  })

  it('住民税（年税額）と一覧（その月の設定と住民税）', async () => {
    loginAs('hr')
    const taxes = await residentTaxesApi.list(TANAKA)
    expect(taxes.map((t) => [t.fiscalYear, t.annualAmount])).toEqual([[2026, '144800']])
    const form = residentTaxFormSchema.parse({
      fiscalYear: '2026',
      juneAmount: '1000',
      monthlyAmount: '1000',
      note: '',
    })
    await expect(residentTaxesApi.create(TANAKA, form)).rejects.toMatchObject({
      status: 409,
      fieldErrors: { fiscalYear: expect.any(String) },
    })
    const june = await salariesApi.overview({ month: '2026-06', keyword: 'E0005' })
    expect(june.total).toBe(1)
    expect(june.list[0]).toMatchObject({ baseSalary: '280000', residentTax: '12800' })
    const nov = await salariesApi.overview({ month: '2026-11', keyword: 'E0005' })
    expect(nov.list[0]).toMatchObject({ baseSalary: '300000', residentTax: '12000' })
    const march = await salariesApi.overview({ month: '2026-03', keyword: 'E0005' })
    expect(march.list[0]).toMatchObject({ salaryId: null, residentTax: null })
    expect((await salariesApi.overview({ keyword: 'B0001' })).total).toBe(0)
  })
})
