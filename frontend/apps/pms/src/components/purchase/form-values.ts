import type { Order } from '@/types/order'
import type { Purchase, PurchaseFormInput, PurchaseLineInput } from '@/types/purchase'

/** 新しい明細行の初期値（人月・精算なし） */
export const newPurchaseLine = (): PurchaseLineInput => ({
  item: '',
  employeeId: '',
  unit: 'month',
  unitPrice: '',
  quantity: '1',
  startDate: '',
  endDate: '',
  settlement: 'none',
  lowerHours: '',
  upperHours: '',
  excessRate: '',
  deductionRate: '',
  salesLineId: '',
  note: '',
})

/** 编辑：表单初始值取自発注（明細 ID を持たせて、保存しても同じ明細として扱う） */
export function toPurchaseFormValues(o: Purchase): PurchaseFormInput {
  return {
    partnerId: o.partnerId,
    contactId: o.contactId ?? '',
    salesOrderId: o.salesOrderId ?? '',
    projectId: o.projectId ?? '',
    title: o.title,
    contractType: o.contractType,
    status: o.status,
    orderDate: o.orderDate ?? '',
    startDate: o.startDate,
    endDate: o.endDate,
    deptId: o.deptId,
    ownerId: o.ownerId,
    currency: o.currency,
    lines: o.lines.map((l) => ({
      id: l.id,
      item: l.item,
      employeeId: l.employeeId ?? '',
      unit: l.unit,
      unitPrice: l.unitPrice,
      quantity: l.quantity,
      startDate: l.startDate ?? '',
      endDate: l.endDate ?? '',
      settlement: l.settlement,
      lowerHours: l.lowerHours ?? '',
      upperHours: l.upperHours ?? '',
      excessRate: l.excessRate ?? '',
      deductionRate: l.deductionRate ?? '',
      salesLineId: l.salesLineId ?? '',
      note: l.note ?? '',
    })),
    files: o.files,
    closingDay: o.closingDay?.toString() ?? '',
    paymentMonth: o.paymentMonth?.toString() ?? '',
    paymentDay: o.paymentDay?.toString() ?? '',
    note: o.note ?? '',
    version: o.version,
  }
}

/** 新建：表单初始值（下書き・準委任、明細 1 行）。取引先を指定して開いた場合はその取引先 */
export const emptyPurchaseFormValues = (
  defaults: { partnerId?: string; projectId?: string; currency?: string } = {},
): PurchaseFormInput => ({
  partnerId: defaults.partnerId ?? '',
  contactId: '',
  salesOrderId: '',
  projectId: defaults.projectId ?? '',
  title: '',
  contractType: 'quasi_mandate',
  status: 'draft',
  startDate: '',
  endDate: '',
  deptId: '',
  ownerId: '',
  currency: defaults.currency ?? '',
  lines: [newPurchaseLine()],
  files: [],
  // 発注先を選ぶと発注先の支払条件・主担当を入れる（空のまま保存しても后台が発注先の支払条件を使う）
  closingDay: '',
  paymentMonth: '',
  paymentDay: '',
  note: '',
})

/**
 * 受注から発注を作成：件名・契約形態・期間・部署・担当・通貨と、明細（品目・要員・単位・数量・期間・精算の基準時間）を
 * 引き継ぎ、明細は受注明細と対応させる。単価・超過/控除単価（発注側の金額）は空欄で、入力してもらう
 */
export const purchaseFromOrder = (o: Order): PurchaseFormInput => ({
  ...emptyPurchaseFormValues({ currency: o.currency }),
  salesOrderId: o.id,
  projectId: o.projectId,
  title: o.title,
  contractType: o.contractType,
  startDate: o.startDate,
  endDate: o.endDate,
  deptId: o.deptId,
  ownerId: o.ownerId,
  lines: o.lines.map((l) => ({
    ...newPurchaseLine(),
    item: l.item,
    employeeId: l.employeeId ?? '',
    unit: l.unit,
    quantity: l.quantity,
    startDate: l.startDate ?? '',
    endDate: l.endDate ?? '',
    settlement: l.settlement,
    lowerHours: l.lowerHours ?? '',
    upperHours: l.upperHours ?? '',
    salesLineId: l.id,
  })),
})
