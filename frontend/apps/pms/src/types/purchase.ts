import { z } from 'zod'
import type { AssertEqual, FileInfo, PageParams } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { nameSchema } from './dept'
import { optionalId, optionalText } from './employee'
import {
  CONTRACT_TYPES,
  MAX_LINES,
  checkLines,
  monthOnlySettlement,
  orderLineObject,
  type ContractType,
  type OrderUnit,
  type Settlement,
} from './order'

export const PURCHASE_STATUSES = ['draft', 'ordered', 'completed', 'cancelled'] as const
export type PurchaseStatus = (typeof PURCHASE_STATUSES)[number]

/** 発注・発注明細・受注の粗利（与后台 PurchaseResponse / PurchaseLineResponse / MarginResponse 一致） */
export type Purchase = Schemas['PurchaseResponse']
export type PurchaseLine = Schemas['PurchaseLineResponse']
export type Margin = Schemas['MarginResponse']

/** 発注日が必須の状態（后台 PurchaseService.ORDERED） */
export const NEEDS_PURCHASE_DATE: readonly PurchaseStatus[] = ['ordered', 'completed']

const optionalDate = z
  .string()
  .transform((v) => v || null)
  .optional()
const requiredDate = z.string().min(1, zodMsg('validation.required'))
const requiredId = (field: Parameters<typeof tr>[0]) =>
  z.string(zodMsg('validation.required')).min(
    1,
    zodMsg('validation.select', () => ({ label: tr(field) })),
  )

/** 発注明細の 1 行：受注明細と同じ + 対応する受注明細。规则与后台 PurchaseLineRequest 一致 */
export const purchaseLineSchema = orderLineObject
  .extend({ salesLineId: optionalId })
  .transform(monthOnlySettlement)

/** 新增 / 编辑表单。规则与后台 PurchaseRequest 一致（番号は自動採番、金額は后台で計算） */
export const purchaseFormSchema = z
  .object({
    partnerId: requiredId('purchase.fields.partner'),
    salesOrderId: optionalId,
    title: nameSchema(200),
    contractType: z.enum(
      CONTRACT_TYPES,
      zodMsg('validation.select', () => ({ label: tr('purchase.fields.contractType') })),
    ),
    status: z.enum(
      PURCHASE_STATUSES,
      zodMsg('validation.select', () => ({ label: tr('purchase.fields.status') })),
    ),
    orderDate: optionalDate,
    startDate: requiredDate,
    endDate: requiredDate,
    deptId: requiredId('purchase.fields.dept'),
    ownerId: requiredId('purchase.fields.owner'),
    currency: z
      .string()
      .transform((v) => v || null)
      .nullable()
      .optional(),
    lines: z
      .array(purchaseLineSchema)
      .min(1, zodMsg('order.linesRequired'))
      .max(MAX_LINES, zodMsg('order.linesMax', { count: MAX_LINES })),
    files: z
      .array(z.custom<FileInfo>())
      .max(20, zodMsg('order.filesMax', { count: 20 }))
      .transform((files): string[] | null => files.map((f) => f.id))
      .optional(),
    note: optionalText(1000),
    version: z.number().nullable().optional(),
  })
  .superRefine((v, ctx) => {
    const issue = (path: (string | number)[], key: Parameters<typeof tr>[0]) =>
      ctx.addIssue({ code: 'custom', path, message: tr(key) })
    if (v.startDate && v.endDate && v.endDate < v.startDate)
      issue(['endDate'], 'order.endBeforeStart')
    if (NEEDS_PURCHASE_DATE.includes(v.status) && !v.orderDate)
      issue(['orderDate'], 'purchase.orderDateRequired')
    // 受注明細は受注を指定したときだけ選べる
    v.lines.forEach((l, i) => {
      if (l.salesLineId && !v.salesOrderId)
        issue(['lines', i, 'salesLineId'], 'purchase.salesLineWithoutOrder')
    })
    checkLines(v, ctx)
  })
export type PurchaseFormInput = z.input<typeof purchaseFormSchema>
export type PurchaseFormValues = z.output<typeof purchaseFormSchema>
export type PurchaseLineInput = z.input<typeof purchaseLineSchema>

// 编译期检查：枚举、表单与后台契约一致
export const _purchaseContract: [
  AssertEqual<PurchaseStatus, Purchase['status']>,
  AssertEqual<ContractType, Purchase['contractType']>,
  AssertEqual<OrderUnit, PurchaseLine['unit']>,
  AssertEqual<Settlement, PurchaseLine['settlement']>,
  AssertEqual<PurchaseFormValues['lines'][number], Schemas['PurchaseLineRequest']>,
  AssertEqual<PurchaseFormValues, Schemas['PurchaseRequest']>,
] = [true, true, true, true, true, true]

export interface PurchaseQuery extends Partial<PageParams> {
  /** AI 条件：ai 视图上的 SQL 条件式（AI 筛选生成，后台以用户的权限只读执行） */
  aiWhere?: string
  /** 発注番号、件名、発注先、担当者、受注番号 */
  keyword?: string
  partnerId?: string
  salesOrderId?: string
  status?: PurchaseStatus
  contractType?: ContractType
  deptId?: string
  ownerId?: string
  /** 発注期間がこの範囲と重なる（yyyy-MM-dd） */
  from?: string
  to?: string
  sort?: string
}
