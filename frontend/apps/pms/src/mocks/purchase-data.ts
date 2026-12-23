import { seeded } from '@sorark/raku/mocks'
import type { Dept } from '@/types/dept'
import type { Employee } from '@/types/employee'
import type { ContractType, Order, OrderUnit } from '@/types/order'
import type { Partner, PartnerContact } from '@/types/partner'
import type { Project } from '@/types/project'
import {
  paymentWarning,
  type Margin,
  type Purchase,
  type PurchaseLine,
  type PurchaseStatus,
} from '@/types/purchase'
import { lineAmount, sumAmounts } from './order-data'
import { tokyoYear, yearSequence } from './numbering'

/** 発注番号（与后台相同：H{年}-連番。年は発注日の年、未定なら開始日の年） */
export const purchaseNumber = (no: number, date?: string | null) =>
  `H${date?.slice(0, 4) ?? tokyoYear()}-${String(no).padStart(4, '0')}`

/** 粗利率（%、小数 1 位、四捨五入）。分母が 0 のときは null。与后台 PurchaseService.rate 相同 */
export const rate = (profit: number, base: number) =>
  base === 0 ? null : (Math.round((profit * 1000) / base) / 10).toFixed(1)

/** 明細の粗利：対応する受注明細と単位が同じときだけ（与后台相同） */
export function withMargin(line: PurchaseLine, salesOrder?: Order): PurchaseLine {
  const sl = line.salesLineId ? salesOrder?.lines.find((l) => l.id === line.salesLineId) : undefined
  const same = sl && sl.unit === line.unit
  const margin = same ? Number(sl.unitPrice) - Number(line.unitPrice) : null
  return {
    ...line,
    salesLine: sl ? { item: sl.item, unit: sl.unit, unitPrice: sl.unitPrice } : null,
    margin: margin == null ? null : String(margin),
    marginRate: margin == null || !sl ? null : rate(margin, Number(sl.unitPrice)),
  }
}

/** 受注の粗利（与后台 PurchaseService.margin 相同：取消以外の発注） */
export function marginOf(order: Order, purchases: Purchase[]): Margin {
  const active = purchases.filter((p) => p.salesOrderId === order.id && p.status !== 'cancelled')
  const bySalesLine = new Map<string, number>()
  for (const p of active)
    for (const l of p.lines)
      if (l.salesLineId)
        bySalesLine.set(l.salesLineId, (bySalesLine.get(l.salesLineId) ?? 0) + Number(l.amount))
  const purchaseAmount = Number(sumAmounts(active.map((p) => p.amount)))
  const profit = Number(order.amount) - purchaseAmount
  return {
    salesOrderId: order.id,
    currency: order.currency,
    salesAmount: order.amount,
    purchaseAmount: String(purchaseAmount),
    grossProfit: String(profit),
    grossProfitRate: rate(profit, Number(order.amount)),
    lines: order.lines.map((l) => {
      const purchased = bySalesLine.get(l.id) ?? 0
      const p = Number(l.amount) - purchased
      return {
        salesLineId: l.id,
        item: l.item,
        employee: l.employee,
        salesAmount: l.amount,
        purchaseAmount: String(purchased),
        grossProfit: String(p),
        grossProfitRate: rate(p, Number(l.amount)),
      }
    }),
  }
}

/** 演示数据（与后台 DemoDataInitializer.demoPurchases 相同） */
export function seedPurchases(
  depts: Dept[],
  employees: Employee[],
  partners: Partner[],
  orders: Order[],
  contacts: PartnerContact[],
  projects: Project[],
): Purchase[] {
  const dept = (code: string) => {
    const d = depts.find((x) => x.code === code)!
    return { deptId: d.id, dept: { code: d.code, name: d.name } }
  }
  const emp = (code: string) => {
    const e = employees.find((x) => x.code === code)!
    return { id: e.id, ref: { code: e.code, name: e.name } }
  }
  // 宛先は主担当、支払条件は発注先の設定（与后台 DemoDataInitializer.createPurchase 相同）
  const partner = (name: string) => {
    const p = partners.find((x) => x.name === name)!
    const contact = contacts.find((c) => c.partnerId === p.id && c.primary)
    return {
      partnerId: p.id,
      partner: { code: p.code, name: p.name },
      contactId: contact?.id ?? null,
      contactName: contact?.name ?? null,
      closingDay: p.closingDay ?? null,
      paymentMonth: p.paymentMonth ?? null,
      paymentDay: p.paymentDay ?? null,
      paymentWarning: paymentWarning(p.closingDay, p.paymentMonth, p.paymentDay),
    }
  }
  const first = orders[0]
  const dispatch = orders.find((o) => o.contractType === 'dispatch')!
  let lineNo = 1
  const line = (
    item: string,
    employee: string | null,
    unit: OrderUnit,
    unitPrice: string,
    quantity: string,
    salesLineId: string | null,
    range?: [excess: string, deduction: string],
  ): PurchaseLine => ({
    id: `pl-${lineNo++}`,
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
    salesLineId,
    salesLine: null,
    margin: null,
    marginRate: null,
    note: null,
  })
  let no = 1
  const purchaseSeq = yearSequence()
  const purchase = (
    partnerName: string,
    salesOrder: Order | null,
    title: string,
    contractType: ContractType,
    status: PurchaseStatus,
    orderDate: string | null,
    startDate: string,
    endDate: string,
    deptCode: string,
    owner: string,
    lines: PurchaseLine[],
    note: string | null,
  ): Purchase => ({
    id: `po-${no++}`,
    number: purchaseNumber(purchaseSeq(orderDate ?? startDate), orderDate ?? startDate),
    ...partner(partnerName),
    salesOrderId: salesOrder?.id ?? null,
    salesOrder: salesOrder ? { code: salesOrder.number, name: salesOrder.title } : null,
    // プロジェクトは受注のプロジェクト
    ...(() => {
      const p = salesOrder ? projects.find((x) => x.id === salesOrder.projectId) : undefined
      return { projectId: p?.id ?? null, project: p ? { code: p.number, name: p.name } : null }
    })(),
    title,
    contractType,
    status,
    orderDate,
    // 承認済みの演示データは承認を経ずに発注済みにしたもの（申請者なし）
    orderedAt: orderDate ? `${orderDate}T01:00:00Z` : null,
    orderedByName: null,
    approval: null,
    deliveredOn: null,
    startDate,
    endDate,
    ...dept(deptCode),
    ownerId: emp(owner).id,
    owner: emp(owner).ref,
    currency: 'JPY',
    amount: sumAmounts(lines.map((l) => l.amount)),
    lines: lines.map((l) => withMargin(l, salesOrder ?? undefined)),
    files: [],
    note,
    version: 0,
    ...seeded('2026-03-20T01:00:00Z'),
  })
  return [
    purchase(
      '株式会社テックパートナーズ',
      first,
      '基幹システム保守・開発支援（PG 要員）',
      'quasi_mandate',
      'ordered',
      '2026-03-20',
      '2026-04-01',
      '2027-03-31',
      'SS1',
      'E0003',
      [
        line('PG（開発支援）', 'B0001', 'month', '600000', '12', first.lines[1].id, [
          '3700',
          '4300',
        ]),
      ],
      '注文請書受領済み',
    ),
    purchase(
      '株式会社テックパートナーズ',
      dispatch,
      'データ入力支援（オペレーター）',
      'dispatch',
      'ordered',
      '2026-05-20',
      '2026-06-01',
      '2026-11-30',
      'DS',
      'E0011',
      [line('データ入力オペレーター', 'B0002', 'hour', '3600', '960', dispatch.lines[0].id)],
      null,
    ),
    purchase(
      '有限会社システムワークス',
      null,
      '社内ナレッジ検索ツールの開発',
      'contract_work',
      'draft',
      null,
      '2027-01-01',
      '2027-03-31',
      'AI',
      'E0009',
      [line('設計・開発一式', null, 'lot', '1800000', '1', null)],
      '見積依頼中',
    ),
  ]
}
