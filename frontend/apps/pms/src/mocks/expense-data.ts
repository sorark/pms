import type { AuditFields } from '@sorark/raku/core'
import { seeded } from '@sorark/raku/mocks'
import type { Employee } from '@/types/employee'
import type { Expense, ExpenseLine } from '@/types/expense'
import type { Order } from '@/types/order'

/** 経費精算（保存形式、后台 expense_claim）。状態の承認中・差し戻しは承認の進行状況から決める */
export interface MockExpense extends AuditFields {
  id: string
  version: number
  number: string
  employeeId: string
  title: string
  currency: string
  totalAmount: string
  /** 后台 ExpenseClaim.Status */
  stage: 'open' | 'approved' | 'confirmed' | 'paid'
  note: string | null
  lines: ExpenseLine[]
  files: Expense['files']
  approvedAt: string | null
  approvedByName: string | null
  confirmedAt: string | null
  confirmedByName: string | null
  paidOn: string | null
  paidAt: string | null
  paidByName: string | null
}

/** 経費精算の番号（K年-連番、与后台 ExpenseService.nextNumber 一致） */
export const expenseNumber = (no: number) =>
  `K${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric' }).format(new Date())}-${String(no).padStart(4, '0')}`

export const sumLineAmounts = (lines: { amount: string }[]) =>
  String(lines.reduce((s, l) => s + Number(l.amount), 0))

const line = (
  expenseDate: string,
  category: ExpenseLine['category'],
  description: string,
  payee: string,
  amount: string,
  orderId: string | null = null,
  projectId: string | null = null,
): ExpenseLine => ({
  expenseDate,
  category,
  description,
  payee,
  amount,
  note: null,
  orderId,
  projectId,
})

/**
 * 演示数据（与后台 DemoDataInitializer.demoExpenses 相同）：田中（E0005）の 11 月の交通費は経理確認済み（受注
 * 「基幹システム保守・開発支援」に関連付け）、
 * 佐藤（E0002）の出張は承認済みで経理の確認待ち、中村（E0008）の書籍購入は未申請（下書き）
 */
export function seedExpenses(employees: Employee[], orders: Order[]): MockExpense[] {
  const sales = orders.find((o) => o.title === '基幹システム保守・開発支援')!
  const order = sales.id
  // 受注の経費は受注のプロジェクト
  const project = sales.projectId
  const id = (code: string) => employees.find((e) => e.code === code)!.id
  const approved = new Date().toISOString()
  const approver = '鈴木 一郎'
  const claim = (
    no: number,
    employeeCode: string,
    title: string,
    lines: ExpenseLine[],
    stage: MockExpense['stage'],
  ): MockExpense => ({
    id: `ex-${no}`,
    version: stage === 'open' ? 0 : stage === 'approved' ? 1 : 2,
    number: expenseNumber(no),
    employeeId: id(employeeCode),
    title,
    currency: 'JPY',
    totalAmount: sumLineAmounts(lines),
    stage,
    note: null,
    lines,
    files: [],
    approvedAt: stage === 'open' ? null : approved,
    approvedByName: stage === 'open' ? null : approver,
    confirmedAt: stage === 'confirmed' ? approved : null,
    confirmedByName: null,
    paidOn: null,
    paidAt: null,
    paidByName: null,
    ...seeded(),
  })
  return [
    claim(
      1,
      'E0005',
      '11 月 客先訪問の交通費',
      [
        line('2026-11-05', 'transport', '新宿 → 横浜（往復）', 'JR 東日本', '1100', order, project),
        line('2026-11-18', 'transport', '新宿 → 品川（往復）', 'JR 東日本', '420', order, project),
      ],
      'confirmed',
    ),
    claim(
      2,
      'E0002',
      '大阪出張（採用説明会）',
      [
        line('2026-12-03', 'transport', '東京 → 新大阪（新幹線・往復）', 'JR 東海', '29440'),
        line('2026-12-03', 'lodging', 'ホテル 1 泊', 'ホテル大阪ベイ', '12800'),
      ],
      'approved',
    ),
    claim(
      3,
      'E0008',
      '技術書の購入',
      [line('2026-12-08', 'books', '『実践 Spring Boot』', '書店', '3960')],
      'open',
    ),
  ]
}
