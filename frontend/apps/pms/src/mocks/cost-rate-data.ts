import { seeded } from '@sorark/raku/mocks'
import type { CostRate } from '@/types/cost-rate'
import type { Employee } from '@/types/employee'

/** 原価単価（endMonth は参照時に計算する） */
export type MockCostRate = Omit<CostRate, 'endMonth'>

/** プロジェクトの予算（未設定は null）。版本号はプロジェクトのもの */
export interface MockProjectBudget {
  sales: string | null
  cost: string | null
  hours: string | null
  currency: string | null
}

/**
 * 演示数据（与后台 DemoDataInitializer.demoCostRates 相同）：正社員・契約社員に 2026-04 から役職に応じた時間単価、
 * 田中（E0005）は 2026-10 から昇給
 */
export function seedCostRates(employees: Employee[]): MockCostRate[] {
  const rates: MockCostRate[] = []
  const add = (e: Employee, startMonth: string, hourlyRate: number, note: string | null) =>
    rates.push({
      id: `cr-${rates.length + 1}`,
      employeeId: e.id,
      startMonth,
      hourlyRate: String(hourlyRate),
      currency: 'JPY',
      note,
      version: 0,
      ...seeded(),
    })
  for (const e of employees) {
    if (e.type !== 'regular' && e.type !== 'contract') continue
    const rate = ['E0001', 'E0002'].includes(e.code)
      ? 6000
      : ['E0003', 'E0004', 'E0011'].includes(e.code)
        ? 5000
        : 3500
    add(e, '2026-04', rate, null)
  }
  const tanaka = employees.find((e) => e.code === 'E0005')
  if (tanaka) add(tanaka, '2026-10', 3800, '昇給')
  return rates
}

/** 演示数据：さくら 基幹システム（pj-1）の予算 売上 2,400 万・原価 1,600 万・3,200 時間 */
export const seedProjectBudgets = (): Record<string, MockProjectBudget> => ({
  'pj-1': { sales: '24000000', cost: '16000000', hours: '3200.00', currency: 'JPY' },
})
