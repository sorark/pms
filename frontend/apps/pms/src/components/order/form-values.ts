import type { Order, OrderFormInput, OrderLineInput } from '@/types/order'

/** 新しい明細行の初期値（人月・精算なし） */
export const newLine = (): OrderLineInput => ({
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
  note: '',
})

/** 编辑：表单初始值取自受注（明細 ID を持たせて、保存しても同じ明細として扱う） */
export function toFormValues(o: Order): OrderFormInput {
  return {
    projectId: o.projectId,
    partnerId: o.partnerId,
    title: o.title,
    contractType: o.contractType,
    status: o.status,
    orderDate: o.orderDate ?? '',
    startDate: o.startDate,
    endDate: o.endDate,
    deptId: o.deptId,
    ownerId: o.ownerId,
    customerOrderNo: o.customerOrderNo ?? '',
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
      note: l.note ?? '',
    })),
    files: o.files,
    note: o.note ?? '',
    version: o.version,
  }
}

/** 新建：表单初始值（見込み・準委任、明細 1 行）。顧客・プロジェクトを指定して開いた場合はそれ */
export const emptyFormValues = (
  defaults: { projectId?: string; partnerId?: string; currency?: string } = {},
): OrderFormInput => ({
  projectId: defaults.projectId ?? '',
  partnerId: defaults.partnerId ?? '',
  title: '',
  contractType: 'quasi_mandate',
  status: 'prospect',
  orderDate: '',
  startDate: '',
  endDate: '',
  deptId: '',
  ownerId: '',
  customerOrderNo: '',
  currency: defaults.currency ?? '',
  lines: [newLine()],
  files: [],
  note: '',
})
