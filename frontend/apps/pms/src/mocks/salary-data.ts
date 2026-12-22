import { seeded } from '@sorark/raku/mocks'
import type { Employee } from '@/types/employee'
import type { ResidentTax, Salary, SalaryAllowanceItem } from '@/types/salary'

/** 給与設定（endMonth・合計は参照時に計算する） */
export type MockSalary = Omit<Salary, 'endMonth' | 'allowanceTotal' | 'monthlyTotal'>
/** 住民税（年税額は参照時に計算する） */
export type MockResidentTax = Omit<ResidentTax, 'annualAmount'>

const allowance = (
  name: string,
  amount: number,
  taxable: boolean,
  overtimeBase: boolean,
): SalaryAllowanceItem => ({ name, amount: String(amount), taxable, overtimeBase })

/**
 * 演示数据（与后台 DemoDataInitializer.demoSalaries 相同）：2026-04 から。幹部は役職手当、一般社員は固定残業（200 時間まで）。
 * 田中（E0005）は 2026-10 に昇給。住民税は 2026 年度
 */
export function seedSalaries(employees: Employee[]) {
  const salaries: MockSalary[] = []
  const residentTaxes: MockResidentTax[] = []
  const add = (
    e: Employee,
    startMonth: string,
    base: number,
    allowances: SalaryAllowanceItem[],
    fixed: number | null,
    standard: number,
  ) =>
    salaries.push({
      id: `sal-${salaries.length + 1}`,
      employeeId: e.id,
      startMonth,
      baseSalary: String(base),
      currency: 'JPY',
      allowances,
      includedHours: fixed == null ? null : '200.00',
      fixedOvertimePay: fixed == null ? null : String(fixed),
      // 社長・部長（E0001・E0002）は管理監督者（与后台 DemoDataInitializer 相同）
      managerial: e.code === 'E0001' || e.code === 'E0002',
      socialInsurance: true,
      healthStandard: String(standard),
      pensionStandard: String(standard),
      employmentInsurance: true,
      taxColumn: 'ko',
      dependents: e.code === 'E0001' ? 2 : 0,
      note: null,
      version: 0,
      ...seeded(),
    })
  const commute = allowance('通勤手当', 15000, false, false)
  for (const e of employees) {
    if (e.type !== 'regular' && e.type !== 'contract') continue
    let tax: number
    if (['E0001', 'E0002'].includes(e.code)) {
      add(e, '2026-04', 600000, [allowance('役職手当', 50000, true, true), commute], null, 650000)
      tax = 40000
    } else if (['E0003', 'E0004', 'E0011'].includes(e.code)) {
      add(e, '2026-04', 450000, [allowance('役職手当', 30000, true, true), commute], null, 500000)
      tax = 25000
    } else {
      add(e, '2026-04', 280000, [commute], 40000, 340000)
      tax = 12000
    }
    residentTaxes.push({
      id: `rt-${residentTaxes.length + 1}`,
      employeeId: e.id,
      fiscalYear: 2026,
      juneAmount: String(tax + 800),
      monthlyAmount: String(tax),
      currency: 'JPY',
      note: null,
      version: 0,
      ...seeded(),
    })
  }
  const tanaka = employees.find((e) => e.code === 'E0005')
  if (tanaka) add(tanaka, '2026-10', 300000, [commute], 40000, 360000)
  return { salaries, residentTaxes }
}
