import { z } from 'zod'
import { amountScale, amountSchema, currencyDigits } from '@sorark/raku/core'
import type { AssertEqual, FileInfo, PageParams } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'
import { nameSchema } from './dept'
import { optionalId, optionalText } from './employee'

export const EXPENSE_CATEGORIES = [
  'transport',
  'lodging',
  'entertainment',
  'meeting',
  'supplies',
  'books',
  'other',
] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]
/** 経費精算で選べる区分（交通費・宿泊費は旅費交通費精算で申請する。既存のデータは表示だけ） */
export const TRAVEL_CATEGORIES: readonly ExpenseCategory[] = ['transport', 'lodging']
export const EXPENSE_INPUT_CATEGORIES = EXPENSE_CATEGORIES.filter(
  (c) => !TRAVEL_CATEGORIES.includes(c),
)

/** 精算の種類：経費精算 / 旅費交通費精算 */
export const EXPENSE_KINDS = ['expense', 'travel'] as const
export type ExpenseKind = (typeof EXPENSE_KINDS)[number]

/** 状態：未申請（却下・取下げを含む）/ 承認中 / 差し戻し / 承認済み / 経理確認済み / 支払済み */
export const EXPENSE_STATES = [
  'open',
  'pending',
  'returned',
  'approved',
  'confirmed',
  'paid',
] as const
export type ExpenseState = (typeof EXPENSE_STATES)[number]

/** 承認の種類（后台 ExpenseClaimApproval.TYPE） */
export const EXPENSE_APPROVAL_TYPE = 'expense.claim'
export const MAX_EXPENSE_LINES = 100

export type Expense = Schemas['ExpenseResponse']
export type ExpenseLine = Schemas['ExpenseLineResponse']

/** 承認申請の内容（后台 ExpensePayload） */
export interface ExpensePayload {
  claimId: string
  version: number
}

export interface ExpenseQuery extends PageParams {
  sort?: string
  keyword?: string
  employeeId?: string
  deptId?: string
  status?: ExpenseState
  mine?: boolean
  /** 支払日（yyyy-MM-dd） */
  paidOn?: string
  /** 種類（省略は両方） */
  kind?: ExpenseKind
}

const requiredDate = z.string().min(1, zodMsg('validation.required'))

/** 明細の 1 行。规则与后台 ExpenseLineRequest 一致（金額は税込、0 より大きい） */
export const expenseLineSchema = z.object({
  expenseDate: requiredDate,
  category: z
    .enum(
      EXPENSE_CATEGORIES,
      zodMsg('validation.select', () => ({ label: tr('expense.line.category') })),
    )
    .refine((c) => !TRAVEL_CATEGORIES.includes(c), zodMsg('expense.categoryTravel')),
  description: nameSchema(200),
  payee: optionalText(100),
  amount: amountSchema().refine((v) => !/^0*(\.0*)?$/.test(v), zodMsg('expense.amountPositive')),
  note: optionalText(200),
  /** 関連する受注（任意）。関連付けた経費は月度粗利で受注の原価に計上する */
  orderId: optionalId,
  /** 関連するプロジェクト（任意）。受注を選んだ明細は受注のプロジェクト（后台で設定） */
  projectId: optionalId,
})

/** 新增 / 编辑表单。规则与后台 ExpenseRequest 一致（番号は自動採番、合計は后台で計算） */
export const expenseFormSchema = z
  .object({
    title: nameSchema(100),
    currency: z
      .string()
      .transform((v) => v || null)
      .nullable()
      .optional(),
    note: optionalText(500),
    lines: z
      .array(expenseLineSchema)
      .min(1, zodMsg('expense.linesRequired'))
      .max(MAX_EXPENSE_LINES, zodMsg('expense.linesMax', { count: MAX_EXPENSE_LINES })),
    files: z
      .array(z.custom<FileInfo>())
      .max(20, zodMsg('order.filesMax', { count: 20 }))
      .transform((files): string[] | null => files.map((f) => f.id))
      .optional(),
    version: z.number().nullable().optional(),
  })
  .superRefine((v, ctx) => {
    // 金額の小数位は通貨による（JPY は整数）。通貨が空のときは后台で既定の通貨として検査
    const digits = v.currency ? currencyDigits(v.currency) : undefined
    v.lines.forEach((l, i) => {
      if (digits !== undefined && l.amount && amountScale(l.amount) > digits)
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'amount'],
          message: tr('validation.amountScale', { currency: v.currency, count: digits }),
        })
    })
  })
export type ExpenseFormInput = z.input<typeof expenseFormSchema>
export type ExpenseFormValues = z.output<typeof expenseFormSchema>
export type ExpenseLineInput = z.input<typeof expenseLineSchema>

/** 経理の差し戻し（理由は本人に通知）。规则与后台 ExpenseReturnRequest 一致 */
export const expenseReturnSchema = z.object({
  version: z.number(),
  reason: nameSchema(500),
})
export type ExpenseReturnValues = z.output<typeof expenseReturnSchema>

/** 支払の登録（選択した経理確認済みの経費）。规则与后台 ExpensePayRequest 一致 */
export const expensePaySchema = z.object({
  ids: z.array(z.string()).min(1),
  paidOn: requiredDate,
})
export type ExpensePayValues = z.output<typeof expensePaySchema>

// 编译期检查：枚举、表单与后台契约一致
export const _expenseContract: [
  AssertEqual<ExpenseCategory, ExpenseLine['category']>,
  AssertEqual<ExpenseKind, Expense['kind']>,
  AssertEqual<ExpenseState, Expense['status']>,
  AssertEqual<z.output<typeof expenseLineSchema>, Schemas['ExpenseLineRequest']>,
  AssertEqual<ExpenseFormValues, Schemas['ExpenseRequest']>,
  AssertEqual<ExpenseReturnValues, Schemas['ExpenseReturnRequest']>,
  AssertEqual<ExpensePayValues, Schemas['ExpensePayRequest']>,
] = [true, true, true, true, true, true, true]
