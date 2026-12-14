import { seeded } from '@sorark/raku/mocks'
import type { PayrollRate, PayslipLineItem } from '@/types/payroll'

/** 料率（endMonth は参照時に計算する） */
export type MockPayrollRate = Omit<PayrollRate, 'endMonth'>

/** 源泉徴収税額表の行（後台 withholding_tax_row と同じ） */
export interface TaxRow {
  lower: number
  upper: number | null
  ko: number[]
  otsu: number
  koRate: number
  otsuRate: number
}

export interface MockTaxTable {
  year: number
  rows: TaxRow[]
  note: string | null
  importedAt: string
}

export interface MockPayrollRun {
  id: string
  /** yyyy-MM */
  month: string
  payDate: string
  status: 'draft' | 'confirmed'
  confirmedAt: string | null
  confirmedByName: string | null
  note: string | null
  version: number
  createdAt: string
  createdByName: string | null
  updatedAt: string
  updatedByName: string | null
}

export interface MockPayslip {
  id: string
  runId: string
  employeeId: string
  currency: string
  workHours: string
  overtimeHours: string
  holidayHours: string
  absenceDays: string
  scheduledDays: number
  hourlyUnit: string
  warnings: string[]
  adjusted: boolean
  lines: PayslipLineItem[]
  version: number
  updatedAt: string
  updatedByName: string | null
}

/** 演示数据（与后台 DemoDataInitializer.demoPayroll 相同）：2026-04 からの料率（演示値） */
export function seedPayrollRates(): MockPayrollRate[] {
  return [
    {
      id: 'prate-1',
      startMonth: '2026-04',
      healthRate: '9.850',
      careRate: '1.590',
      pensionRate: '18.300',
      childRate: '0.230',
      employmentRate: '0.550',
      monthlyHours: '160.00',
      overtimePremium: '1.25',
      holidayPremium: '1.35',
      note: '演示値：協会けんぽ・厚生労働省の公表値で更新してください',
      version: 0,
      ...seeded(),
    },
  ]
}

export const DEMO_TAX_NOTE = '演示用の概算値（国税庁の月額表を取り込んでください）'

/** 甲欄の概算（与后台 DemoTaxTable.ko 相同） */
function ko(x: number, dependents: number) {
  let deduction: number
  if (x <= 158_333) deduction = 54_167
  else if (x <= 299_999) deduction = x * 0.3 + 6_667
  else if (x <= 549_999) deduction = x * 0.2 + 36_667
  else if (x <= 708_330) deduction = x * 0.1 + 91_667
  else deduction = 162_500
  const b = x - deduction - 48_334 - 31_667 * dependents
  if (b <= 0) return 0
  let tax: number
  if (b <= 162_500) tax = b * 0.05105
  else if (b <= 275_000) tax = b * 0.1021 - 8_296
  else if (b <= 579_167) tax = b * 0.2042 - 36_374
  else if (b <= 750_000) tax = b * 0.23483 - 54_113
  else tax = b * 0.33693 - 130_688
  return Math.max(0, Math.floor(tax / 10) * 10)
}

const otsu = (x: number) => Math.max(Math.floor((x * 0.1021) / 10) * 10, ko(x, 0) * 2)

/** 演示用の源泉徴収税額表（概算、与后台 DemoTaxTable.rows 相同） */
export function demoTaxRows(): TaxRow[] {
  const row = (lower: number, upper: number | null, koRate: number, otsuRate: number): TaxRow => ({
    lower,
    upper,
    ko: Array.from({ length: 8 }, (_, n) => ko(lower, n)),
    otsu: otsu(lower),
    koRate,
    otsuRate,
  })
  const rows: TaxRow[] = [
    { lower: 0, upper: 88_000, ko: Array(8).fill(0), otsu: 0, koRate: 0, otsuRate: 3.063 },
  ]
  let lower = 88_000
  while (lower < 740_000) {
    const upper = Math.min(lower + (lower < 290_000 ? 2_000 : 3_000), 740_000)
    rows.push(row(lower, upper, 0, 0))
    lower = upper
  }
  rows.push(row(740_000, null, 20.42, 40.84))
  return rows
}

export function seedTaxTables(): MockTaxTable[] {
  const { updatedAt } = seeded()
  return [2027, 2026].map((year) => ({
    year,
    rows: demoTaxRows(),
    note: DEMO_TAX_NOTE,
    importedAt: updatedAt,
  }))
}
