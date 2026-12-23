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

/** 承認済み（発注済み・完了）：注文書を送付できる（后台 PurchaseService.APPROVED） */
export const APPROVED_PURCHASE: readonly PurchaseStatus[] = ['ordered', 'completed']

/**
 * 保存時に選べる状態（后台 PurchaseService.update と同じ規則）：新建は下書きのみ、下書きは下書きか取消、
 * 承認済みは発注済み・完了・下書き（差し戻し）・取消。発注済みにするのは承認
 */
export const selectableStatuses = (current?: PurchaseStatus): PurchaseStatus[] =>
  current == null
    ? ['draft']
    : current === 'draft'
      ? ['draft', 'cancelled']
      : current === 'cancelled'
        ? ['cancelled']
        : ['ordered', 'completed', 'draft', 'cancelled']

/** 支払条件の警告（下請法・フリーランス法の 60 日）。与后台 PaymentTermsWarning.of 相同 */
export type PaymentWarning = NonNullable<Purchase['paymentWarning']>
export function paymentWarning(
  closingDay?: number | null,
  paymentMonth?: number | null,
  paymentDay?: number | null,
): PaymentWarning | null {
  if (closingDay == null || paymentMonth == null || paymentDay == null) return 'missing'
  // 31 日がある月（2027-01）を基準にする。締日・支払日の 31 は月末
  const day = (monthOffset: number, d: number) => {
    const last = new Date(Date.UTC(2027, monthOffset + 1, 0)).getUTCDate()
    return Date.UTC(2027, monthOffset, Math.min(d, last))
  }
  const payment = day(paymentMonth, paymentDay)
  const limit = closingDay >= 28 ? day(1, 31) : day(1, closingDay)
  return payment > limit ? 'over_60' : null
}

/** 支払条件の選択（空は null） */
const optionalNumber = z
  .string()
  .transform((v) => (v ? Number(v) : null))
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
    contactId: optionalId,
    salesOrderId: optionalId,
    projectId: optionalId,
    title: nameSchema(200),
    contractType: z.enum(
      CONTRACT_TYPES,
      zodMsg('validation.select', () => ({ label: tr('purchase.fields.contractType') })),
    ),
    status: z.enum(
      PURCHASE_STATUSES,
      zodMsg('validation.select', () => ({ label: tr('purchase.fields.status') })),
    ),
    /** 下書きのときだけ：すでに発注した過去の発注を後から登録するときの発注日（空は承認日） */
    orderDate: z
      .string()
      .transform((v) => v || null)
      .nullable()
      .optional(),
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
    closingDay: optionalNumber,
    paymentMonth: optionalNumber,
    paymentDay: optionalNumber,
    note: optionalText(1000),
    version: z.number().nullable().optional(),
  })
  .superRefine((v, ctx) => {
    const issue = (path: (string | number)[], key: Parameters<typeof tr>[0]) =>
      ctx.addIssue({ code: 'custom', path, message: tr(key) })
    if (v.startDate && v.endDate && v.endDate < v.startDate)
      issue(['endDate'], 'order.endBeforeStart')
    // 支払条件は 3 項目とも入力するかすべて空：未入力の項目の下に表示
    const terms = ['closingDay', 'paymentMonth', 'paymentDay'] as const
    const missing = terms.filter((k) => v[k] == null)
    if (missing.length > 0 && missing.length < terms.length)
      issue([missing[0]], 'partner.paymentTermsIncomplete')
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
  projectId?: string
  status?: PurchaseStatus
  contractType?: ContractType
  deptId?: string
  ownerId?: string
  /** 発注期間がこの範囲と重なる（yyyy-MM-dd） */
  from?: string
  to?: string
  sort?: string
}

/** 承認申請（後台 PurchaseOrderApproval）の申請内容 */
export interface PurchasePayload {
  purchaseId: string
  /** 申請時の発注の版本号 */
  purchaseVersion: number
}
export const PURCHASE_APPROVAL_TYPE = 'purchase.order'
