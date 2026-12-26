import { z } from 'zod'
import {
  amountScale,
  amountSchema,
  currencyDigits,
  optionalAmountSchema,
  type AssertEqual,
  type FileInfo,
  type PageParams,
} from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { nameSchema } from './dept'
import { optionalId, optionalText } from './employee'

export const CONTRACT_TYPES = ['quasi_mandate', 'contract_work', 'dispatch', 'other'] as const
export const ORDER_STATUSES = ['prospect', 'ordered', 'completed', 'lost', 'cancelled'] as const
export const ORDER_UNITS = ['month', 'hour', 'lot'] as const
export const SETTLEMENTS = ['none', 'range'] as const
export type ContractType = (typeof CONTRACT_TYPES)[number]
export type OrderStatus = (typeof ORDER_STATUSES)[number]
export type OrderUnit = (typeof ORDER_UNITS)[number]
export type Settlement = (typeof SETTLEMENTS)[number]

/** 受注・受注明細（与后台 OrderResponse / OrderLineResponse 一致） */
export type Order = Schemas['OrderResponse']
export type OrderLine = Schemas['OrderLineResponse']

/** 受注日が必須の状態（后台 OrderService.ORDERED） */
export const NEEDS_ORDER_DATE: readonly OrderStatus[] = ['ordered', 'completed']

/**
 * 表单中可选的状态（与后台 OrderService 的规则一致）：受注・完了只能经承认（見込み → 申请 → 承认）。
 * 新建与見込み・失注・取消的受注只能选見込み・失注・取消；受注・完了的受注可以选全部
 * （修改承认对象的内容后，即使选受注也会退回見込み）
 */
export const selectableOrderStatuses = (current?: OrderStatus): OrderStatus[] =>
  current && NEEDS_ORDER_DATE.includes(current)
    ? [...ORDER_STATUSES]
    : ['prospect', 'lost', 'cancelled']

/** 承認申請（後台 SalesOrderApproval）の申請内容 */
export interface OrderPayload {
  orderId: string
  /** 申請時の受注の版本号 */
  orderVersion: number
}
export const ORDER_APPROVAL_TYPE = 'sales.order'

/** 明細の上限（后台 @Size(max = 100)） */
export const MAX_LINES = 100

/** 日期（yyyy-MM-dd）或空 → null */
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

/** 全角数字・カンマを入力しても受け付ける */
const toNumberText = (v: string) => v.normalize('NFKC').replaceAll(',', '').trim()

/** 数量：0 より大きく、整数 7 桁・小数 2 桁まで（后台 @DecimalMin(inclusive = false) @Digits(7, 2)） */
const quantitySchema = z
  .string()
  .overwrite(toNumberText)
  .min(1, zodMsg('validation.required'))
  .regex(/^\d{1,7}(\.\d{1,2})?$/, zodMsg('order.quantityFormat'))
  .refine((v) => Number(v) > 0, zodMsg('order.quantityFormat'))

/** 基準時間：0〜999.9、小数 1 桁まで。空は null */
const hoursSchema = z
  .string()
  .overwrite(toNumberText)
  .refine((v) => !v || /^\d{1,3}(\.\d)?$/.test(v), zodMsg('order.hoursFormat'))
  .transform((v) => v || null)
  .optional()

/**
 * 受注明細の 1 行。规则与后台 OrderLineRequest 一致。
 * 単位が人月でない行は精算なしとして送る（精算の項目は人月の行にだけ表示する）
 */
export const orderLineObject = z.object({
  /** 既存の明細 ID（コピーした行・新しい行は空） */
  id: z.string().nullable().optional(),
  item: nameSchema(100),
  employeeId: optionalId,
  unit: z.enum(ORDER_UNITS),
  unitPrice: amountSchema(),
  quantity: quantitySchema,
  startDate: optionalDate,
  endDate: optionalDate,
  settlement: z.enum(SETTLEMENTS),
  lowerHours: hoursSchema,
  upperHours: hoursSchema,
  excessRate: optionalAmountSchema(),
  deductionRate: optionalAmountSchema(),
  note: optionalText(500),
})

/** 単位が人月でない行は精算なし */
export const monthOnlySettlement = <L extends { unit: OrderUnit; settlement: Settlement }>(l: L) =>
  l.unit === 'month' ? l : { ...l, settlement: 'none' as const }

export const orderLineSchema = orderLineObject.transform(monthOnlySettlement)

/** 新增 / 编辑表单。规则与后台 OrderRequest 一致（番号は自動採番、金額は后台で計算） */
export const orderFormSchema = z
  .object({
    /** 所属プロジェクト（必須。社内プロジェクトは選べない、顧客はプロジェクトの顧客と同じ：后台で検査） */
    projectId: requiredId('order.fields.project'),
    partnerId: requiredId('order.fields.partner'),
    title: nameSchema(200),
    contractType: z.enum(
      CONTRACT_TYPES,
      zodMsg('validation.select', () => ({ label: tr('order.fields.contractType') })),
    ),
    status: z.enum(
      ORDER_STATUSES,
      zodMsg('validation.select', () => ({ label: tr('order.fields.status') })),
    ),
    orderDate: optionalDate,
    startDate: requiredDate,
    endDate: requiredDate,
    deptId: requiredId('order.fields.dept'),
    ownerId: requiredId('order.fields.owner'),
    customerOrderNo: optionalText(50),
    /** 只启用一种币种时不显示，提交为空（后台取默认币种） */
    currency: z
      .string()
      .transform((v) => v || null)
      .nullable()
      .optional(),
    lines: z
      .array(orderLineSchema)
      .min(1, zodMsg('order.linesRequired'))
      .max(MAX_LINES, zodMsg('order.linesMax', { count: MAX_LINES })),
    /** 添付：画面ではファイル情報、送信するのは ID */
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
    if (NEEDS_ORDER_DATE.includes(v.status) && !v.orderDate)
      issue(['orderDate'], 'order.orderDateRequired')
    checkLines(v, ctx)
  })

type LineValues = {
  unitPrice: string
  excessRate?: string | null
  deductionRate?: string | null
  startDate?: string | null
  endDate?: string | null
  settlement: Settlement
  lowerHours?: string | null
  upperHours?: string | null
}

/** 明細の項目間検査（受注・発注で共通）：金額の小数位、明細期間、精算条件 */
export function checkLines(
  v: { currency?: string | null; startDate: string; endDate: string; lines: LineValues[] },
  ctx: z.RefinementCtx,
) {
  const issue = (path: (string | number)[], key: Parameters<typeof tr>[0]) =>
    ctx.addIssue({ code: 'custom', path, message: tr(key) })
  // 金額の小数位は通貨による（JPY は整数）。通貨が空のときは后台で既定の通貨として検査
  const digits = v.currency ? currencyDigits(v.currency) : undefined
  v.lines.forEach((l, i) => {
    for (const key of ['unitPrice', 'excessRate', 'deductionRate'] as const) {
      const amount = l[key]
      if (digits !== undefined && amount && amountScale(amount) > digits)
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, key],
          message: tr('validation.amountScale', { currency: v.currency, count: digits }),
        })
    }
    // 明細期間は受注・発注の期間内（yyyy-MM-dd は文字列のまま比較できる）
    const outside = (d?: string | null) =>
      !!d && !!v.startDate && !!v.endDate && (d < v.startDate || d > v.endDate)
    if (outside(l.startDate)) issue(['lines', i, 'startDate'], 'order.linePeriodOutside')
    if (outside(l.endDate)) issue(['lines', i, 'endDate'], 'order.linePeriodOutside')
    if (l.startDate && l.endDate && l.endDate < l.startDate)
      issue(['lines', i, 'endDate'], 'order.endBeforeStart')
    if (l.settlement === 'range') {
      for (const key of ['lowerHours', 'upperHours', 'excessRate', 'deductionRate'] as const)
        if (!l[key]) issue(['lines', i, key], 'validation.required')
      if (l.lowerHours && l.upperHours && Number(l.upperHours) <= Number(l.lowerHours))
        issue(['lines', i, 'upperHours'], 'order.settlementHours')
    }
  })
}
export type OrderFormInput = z.input<typeof orderFormSchema>
export type OrderFormValues = z.output<typeof orderFormSchema>
export type OrderLineInput = z.input<typeof orderLineSchema>

// 编译期检查：枚举、表单与后台契约一致
export const _orderContract: [
  AssertEqual<ContractType, Order['contractType']>,
  AssertEqual<OrderStatus, Order['status']>,
  AssertEqual<OrderUnit, OrderLine['unit']>,
  AssertEqual<Settlement, OrderLine['settlement']>,
  AssertEqual<OrderFormValues['lines'][number], Schemas['OrderLineRequest']>,
  AssertEqual<OrderFormValues, Schemas['OrderRequest']>,
] = [true, true, true, true, true, true]

export interface OrderQuery extends Partial<PageParams> {
  /** AI 条件：ai 视图上的 SQL 条件式（AI 筛选生成，后台以用户的权限只读执行） */
  aiWhere?: string
  /** 受注番号、件名、先方注文番号、顧客名 */
  keyword?: string
  projectId?: string
  partnerId?: string
  status?: OrderStatus
  contractType?: ContractType
  deptId?: string
  ownerId?: string
  /** 受注期間がこの範囲と重なる（yyyy-MM-dd） */
  from?: string
  to?: string
  /** 排序 field.asc | field.desc，默认番号降順 */
  sort?: string
}
