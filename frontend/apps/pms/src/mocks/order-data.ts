import { seeded } from '@sorark/raku/mocks'
import type { Dept } from '@/types/dept'
import type { Employee } from '@/types/employee'
import type { Order, OrderLine, OrderStatus, ContractType, OrderUnit } from '@/types/order'
import type { Partner } from '@/types/partner'
import type { Project } from '@/types/project'
import { tokyoYear, yearSequence } from './numbering'

/** 受注番号（与后台相同：J{年}-連番。年は受注日の年、未定なら開始日の年） */
export const orderNumber = (no: number, date?: string | null) =>
  `J${date?.slice(0, 4) ?? tokyoYear()}-${String(no).padStart(4, '0')}`

/** 単価 × 数量（JPY：整数に切り捨て）。后台 OrderService と同じ規則 */
export function lineAmount(unitPrice: string, quantity: string) {
  // 小数 2 桁までの数量 × 整数の単価：100 倍して整数で計算し、浮動小数の誤差を避ける
  const q = Math.round(Number(quantity) * 100)
  const p = Math.round(Number(unitPrice) * 100)
  return String(Math.floor((p * q) / 10000))
}

/** 合計（JPY は整数） */
export const sumAmounts = (amounts: string[]) => String(amounts.reduce((s, a) => s + Number(a), 0))

/** 演示数据（与后台 DemoDataInitializer.demoOrders 相同） */
export function seedOrders(
  depts: Dept[],
  employees: Employee[],
  partners: Partner[],
  projects: Project[],
): Order[] {
  const project = (no: number) => {
    const p = projects[no - 1]
    return { projectId: p.id, project: { code: p.number, name: p.name } }
  }
  const dept = (code: string) => {
    const d = depts.find((x) => x.code === code)!
    return { deptId: d.id, dept: { code: d.code, name: d.name } }
  }
  const emp = (code: string) => {
    const e = employees.find((x) => x.code === code)!
    return { id: e.id, ref: { code: e.code, name: e.name } }
  }
  const partner = (name: string) => {
    const p = partners.find((x) => x.name === name)!
    return { partnerId: p.id, partner: { code: p.code, name: p.name } }
  }
  let lineNo = 1
  const line = (
    item: string,
    employee: string | null,
    unit: OrderUnit,
    unitPrice: string,
    quantity: string,
    range?: [excess: string, deduction: string],
  ): OrderLine => ({
    id: `ol-${lineNo++}`,
    item,
    employeeId: employee ? emp(employee).id : null,
    employee: employee ? emp(employee).ref : null,
    unit,
    unitPrice,
    quantity,
    amount: lineAmount(unitPrice, quantity),
    startDate: null,
    endDate: null,
    settlement: range ? 'range' : 'none',
    lowerHours: range ? '140' : null,
    upperHours: range ? '180' : null,
    excessRate: range?.[0] ?? null,
    deductionRate: range?.[1] ?? null,
    note: null,
  })
  let no = 1
  const orderSeq = yearSequence()
  const order = (
    projectNo: number,
    customer: string,
    title: string,
    contractType: ContractType,
    status: OrderStatus,
    orderDate: string | null,
    startDate: string,
    endDate: string,
    deptCode: string,
    owner: string,
    customerOrderNo: string | null,
    lines: OrderLine[],
    note: string | null,
  ): Order => {
    const n = no++
    return {
      id: `o-${n}`,
      number: orderNumber(orderSeq(orderDate ?? startDate), orderDate ?? startDate),
      ...project(projectNo),
      ...partner(customer),
      title,
      contractType,
      status,
      orderDate,
      startDate,
      endDate,
      ...dept(deptCode),
      ownerId: emp(owner).id,
      owner: emp(owner).ref,
      customerOrderNo,
      currency: 'JPY',
      amount: sumAmounts(lines.map((l) => l.amount)),
      lines,
      files: [],
      note,
      version: 0,
      ...seeded(),
    }
  }
  return [
    order(
      1,
      '株式会社さくらシステムズ',
      '基幹システム保守・開発支援',
      'quasi_mandate',
      'ordered',
      '2026-03-10',
      '2026-04-01',
      '2027-03-31',
      'SS1',
      'E0003',
      'SK-2026-0042',
      [
        line('SE（開発支援）', 'E0005', 'month', '800000', '12', ['5000', '5700']),
        line('PG（開発支援）', 'B0001', 'month', '700000', '12', ['4300', '5000']),
      ],
      '毎月末に作業報告書を提出',
    ),
    order(
      1,
      '株式会社さくらシステムズ',
      '基幹システム保守（年間）',
      'other',
      'ordered',
      '2026-03-10',
      '2026-04-01',
      '2027-03-31',
      'SS1',
      'E0003',
      null,
      [line('システム保守（月額）', null, 'month', '150000', '12')],
      null,
    ),
    order(
      2,
      '東都物産株式会社',
      '物流システム改修',
      'quasi_mandate',
      'completed',
      '2025-09-20',
      '2025-10-01',
      '2026-03-31',
      'SS2',
      'E0004',
      'TT-25-118',
      [line('SE（改修）', 'E0007', 'month', '750000', '6')],
      null,
    ),
    order(
      3,
      '株式会社みらいデータ',
      'データ分析基盤構築',
      'contract_work',
      'prospect',
      null,
      '2026-07-01',
      '2026-12-31',
      'DS',
      'E0011',
      null,
      [
        line('要件定義', null, 'lot', '3000000', '1'),
        line('設計・開発・テスト', null, 'lot', '12000000', '1'),
      ],
      '見積提出済み（6 月中に回答予定）',
    ),
    order(
      4,
      '株式会社みらいデータ',
      'データ入力支援（派遣）',
      'dispatch',
      'ordered',
      '2026-05-15',
      '2026-06-01',
      '2026-11-30',
      'DS',
      'E0011',
      null,
      [line('データ入力オペレーター', 'B0002', 'hour', '4500', '960')],
      null,
    ),
    order(
      5,
      '東都物産株式会社',
      '在庫需要予測 AI の検証',
      'contract_work',
      'lost',
      null,
      '2026-04-01',
      '2026-06-30',
      'AI',
      'E0009',
      null,
      [line('PoC 一式', null, 'lot', '2500000', '1')],
      '他社に決定',
    ),
    // 中村（E0008、member）の作業時間の入力先
    order(
      6,
      '東都物産株式会社',
      '販売管理システム追加開発',
      'quasi_mandate',
      'ordered',
      '2026-09-15',
      '2026-10-01',
      '2027-03-31',
      'SS1',
      'E0003',
      'TT-26-077',
      [line('SE（追加開発）', 'E0008', 'month', '720000', '6', ['4500', '5100'])],
      null,
    ),
  ]
}
