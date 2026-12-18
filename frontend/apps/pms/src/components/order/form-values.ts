import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  endOfMonth,
  format,
  isLastDayOfMonth,
  parseISO,
} from 'date-fns'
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

/**
 * 次の期間：前の期間の翌日から同じ長さ。前の期間が月初〜月末なら同じ月数の月末まで（4/1〜6/30 → 7/1〜9/30）、
 * それ以外は同じ日数
 */
export function nextPeriod(start: string, end: string): { startDate: string; endDate: string } {
  const s = parseISO(start)
  const e = parseISO(end)
  const nextStart = addDays(e, 1)
  const wholeMonths = s.getDate() === 1 && isLastDayOfMonth(e)
  const nextEnd = wholeMonths
    ? endOfMonth(addMonths(nextStart, differenceInCalendarMonths(e, s)))
    : addDays(nextStart, differenceInCalendarDays(e, s))
  return { startDate: format(nextStart, 'yyyy-MM-dd'), endDate: format(nextEnd, 'yyyy-MM-dd') }
}

/**
 * 契約更新：前の受注をコピーして次の期間の受注を作る（同じプロジェクト・顧客・件名・明細・単価・要員）。
 * 状態は見込み、受注日・先方注文番号・添付は空。前の期間の途中で終わった明細（要員の退場など）は引き継がない。
 * 明細に期間を指定していたものは新しい期間にする
 */
export function renewalFormValues(o: Order): OrderFormInput {
  const period = nextPeriod(o.startDate, o.endDate)
  const base = toFormValues(o)
  return {
    ...base,
    status: 'prospect',
    orderDate: '',
    ...period,
    customerOrderNo: '',
    lines: base.lines
      .filter((l) => !l.endDate || l.endDate >= o.endDate)
      .map(({ id: _id, ...l }) => ({
        ...l,
        startDate: l.startDate ? period.startDate : '',
        endDate: l.endDate ? period.endDate : '',
      })),
    files: [],
    version: undefined,
  }
}
