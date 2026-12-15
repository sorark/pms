import type { AuditFields } from '@sorark/raku/core'
import { seeded } from '@sorark/raku/mocks'
import type { Employee } from '@/types/employee'
import type { Expense, ExpenseKind, ExpenseLine } from '@/types/expense'
import type { TravelLine, TravelRule } from '@/types/travel-expense'
import type { Order } from '@/types/order'

/** 経費精算（保存形式、后台 expense_claim）。状態の承認中・差し戻しは承認の進行状況から決める */
export interface MockExpense extends AuditFields {
  id: string
  version: number
  number: string
  employeeId: string
  /** 種類と旅費交通費の対象月（yyyy-MM） */
  kind: ExpenseKind
  month: string | null
  title: string
  currency: string
  totalAmount: string
  /** 后台 ExpenseClaim.Status */
  stage: 'open' | 'approved' | 'confirmed' | 'paid'
  note: string | null
  lines: ExpenseLine[]
  /** 旅費交通費の明細（受注・プロジェクトの名称と上限超えは表示時に付ける） */
  travelLines: MockTravelLine[]
  files: Expense['files']
  approvedAt: string | null
  approvedByName: string | null
  confirmedAt: string | null
  confirmedByName: string | null
  paidOn: string | null
  paidAt: string | null
  paidByName: string | null
}

export type MockTravelLine = Omit<
  TravelLine,
  'orderNumber' | 'orderTitle' | 'projectNumber' | 'projectName' | 'overLimit'
>

/** 旅費規程（保存形式、后台 travel_rule。endMonth は表示時に計算） */
export type MockTravelRule = Omit<TravelRule, 'endMonth'>

/** 経費精算 K年-連番 / 旅費交通費精算 T年-連番（与后台 ExpenseService.nextNumber 一致） */
export const expenseNumber = (no: number, kind: ExpenseKind = 'expense') =>
  `${kind === 'travel' ? 'T' : 'K'}${new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric' }).format(new Date())}-${String(no).padStart(4, '0')}`

/** 演示用の旅費規程（与后台 DemoDataInitializer.demoExpenses 相同） */
export function seedTravelRules(): MockTravelRule[] {
  return [
    {
      id: 'trule-1',
      startMonth: '2026-01',
      currency: 'JPY',
      perDiemDay: '1000',
      perDiemStay: '2000',
      lodgingLimit: '10000',
      note: '演示用の旅費規程',
      version: 0,
      ...seeded(),
    },
  ]
}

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

const travel = (
  lineDate: string,
  type: TravelLine['type'],
  amount: string,
  purpose: string,
  extra: Partial<MockTravelLine> = {},
): MockTravelLine => ({
  lineDate,
  type,
  transport: null,
  fromPlace: null,
  toPlace: null,
  roundTrip: false,
  unitAmount: amount,
  amount,
  purpose,
  note: null,
  orderId: null,
  projectId: null,
  ...extra,
})

/** 交通費（往復、fare は片道運賃） */
const transport = (
  lineDate: string,
  transport: NonNullable<TravelLine['transport']>,
  fromPlace: string,
  toPlace: string,
  fare: string,
  purpose: string,
  orderId: string | null = null,
  projectId: string | null = null,
) =>
  travel(lineDate, 'transport', String(Number(fare) * 2), purpose, {
    transport,
    fromPlace,
    toPlace,
    roundTrip: true,
    unitAmount: fare,
    orderId,
    projectId,
  })

/**
 * 演示数据（与后台 DemoDataInitializer.demoExpenses 相同）：田中（E0005）の 11 月の旅費交通費は経理確認済み（受注
 * 「基幹システム保守・開発支援」に関連付け）、佐藤（E0002）の 12 月の旅費交通費（大阪出張、宿泊費は上限超え）は承認済みで
 * 経理の確認待ち、中村（E0008）の書籍購入の経費精算は未申請（下書き）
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
    travelLines: MockTravelLine[] = [],
    month: string | null = null,
  ): MockExpense => ({
    id: `ex-${no}`,
    version: stage === 'open' ? 0 : stage === 'approved' ? 1 : 2,
    number: expenseNumber(month ? no : 1, month ? 'travel' : 'expense'),
    employeeId: id(employeeCode),
    kind: month ? 'travel' : 'expense',
    month,
    title,
    currency: 'JPY',
    totalAmount: sumLineAmounts(month ? travelLines : lines),
    stage,
    note: null,
    lines,
    travelLines,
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
      '旅費交通費 2026-11',
      [],
      'confirmed',
      [
        transport(
          '2026-11-05',
          'train',
          '新宿',
          '横浜',
          '550',
          '客先訪問（定例会）',
          order,
          project,
        ),
        transport(
          '2026-11-18',
          'train',
          '新宿',
          '品川',
          '210',
          '客先訪問（リリース打合せ）',
          order,
          project,
        ),
      ],
      '2026-11',
    ),
    claim(
      2,
      'E0002',
      '旅費交通費 2026-12',
      [],
      'approved',
      [
        transport('2026-12-03', 'shinkansen', '東京', '新大阪', '14720', '大阪出張（採用説明会）'),
        travel('2026-12-03', 'lodging', '12800', 'ホテル大阪ベイ 1 泊', {
          note: '説明会会場近くのホテルが満室のため',
        }),
        travel('2026-12-03', 'per_diem_stay', '2000', '大阪出張（採用説明会）'),
        travel('2026-12-04', 'per_diem_day', '1000', '大阪出張（採用説明会）'),
      ],
      '2026-12',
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

/**
 * 経費・旅費交通費の明細をまとめた原価の明細（与后台 view expense_cost_line 一致）。category は経費の区分、旅費交通費は
 * transport / lodging / per_diem
 */
export const costLines = (c: MockExpense) => [
  ...c.lines.map((l) => ({
    date: l.expenseDate,
    category: l.category as string,
    description: l.description,
    amount: l.amount,
    orderId: l.orderId ?? null,
    projectId: l.projectId ?? null,
  })),
  ...c.travelLines.map((l) => ({
    date: l.lineDate,
    category: l.type.startsWith('per_diem') ? 'per_diem' : l.type,
    description: l.purpose,
    amount: l.amount,
    orderId: l.orderId ?? null,
    projectId: l.projectId ?? null,
  })),
]
