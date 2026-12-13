import { z } from 'zod'
import type { AssertEqual, FileInfo, PageParams } from '@sorark/raku/core'
import { zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'

/** 作業区分：受注明細の作業 / 待機 / 研修 / 社内開発 / その他 */
export const WORK_CATEGORIES = ['order', 'standby', 'training', 'internal', 'other'] as const
export type WorkCategory = (typeof WORK_CATEGORIES)[number]
/** 作業表の状態：未提出 / 承認中 / 差し戻し / 承認済み */
export const WORK_MONTH_STATES = ['open', 'pending', 'returned', 'approved'] as const
export type WorkMonthState = (typeof WORK_MONTH_STATES)[number]

/** 承認申請の種類（后台 WorkMonthApproval.TYPE） */
export const WORKTIME_APPROVAL_TYPE = 'worktime.month'

export type WorkMonth = Schemas['WorkMonthResponse']
export type WorkEntry = Schemas['WorkEntryResponse']
export type WorkAssignment = Schemas['WorkAssignment']
export type WorkMonthRow = Schemas['WorkMonthRow']
/** 受注の作業実績（月 × 明細 × 要員、承認済みかどうか） */
export type OrderWorkActual = Schemas['OrderActualRow']
/** 未提出者への通知（employeeIds は一覧で選択した社員） */
export type WorkRemindRequest = Schemas['WorkRemindRequest']
/** 承認申請の内容（后台 WorkMonthPayload） */
export interface WorkMonthPayload {
  workMonthId: string
  version: number
}

/** 一日の時刻の選択肢（15 分単位、HH:mm） */
export const TIME_OPTIONS = Array.from({ length: 96 }, (_, i) => {
  const h = String(Math.floor(i / 4)).padStart(2, '0')
  const m = String((i % 4) * 15).padStart(2, '0')
  return `${h}:${m}`
})
/** 休憩の選択肢（分、15 分単位で 3 時間まで） */
export const BREAK_OPTIONS = Array.from({ length: 13 }, (_, i) => i * 15)

/** 后台の LocalTime（HH:mm または HH:mm:ss）を HH:mm に */
export const hhmm = (time: string) => time.slice(0, 5)

/** 時刻・備考のどれも入力していない行（画面に並べた日付の空行）：検査せず、保存しない */
export const isBlankEntry = (v: { startTime?: string; endTime?: string; note?: string | null }) =>
  !v.startTime && !v.endTime && !v.note?.trim()

/**
 * 明細の 1 行。规则与后台 WorkEntryRequest 一致（15 分単位・終了 > 開始・休憩 < 作業時間、受注明細は区分が order のとき必須）。
 * 空行（isBlankEntry）は検査しない。対象月・担当している明細・時間の重なりは后台で検査し、該当する行の項目に表示する
 */
export const workEntrySchema = z
  .object({
    date: z.string().min(1, zodMsg('validation.required')),
    category: z.enum(WORK_CATEGORIES),
    orderLineId: z.string().nullable().optional(),
    startTime: z.string(),
    endTime: z.string(),
    breakMinutes: z.coerce.number().int().min(0).max(1440),
    note: z.string().max(200, zodMsg('validation.maxLength', { count: 200 })),
  })
  .superRefine((v, ctx) => {
    if (isBlankEntry(v)) return
    if (!v.startTime)
      ctx.addIssue({ code: 'custom', path: ['startTime'], ...zodMsg('validation.required') })
    if (!v.endTime)
      ctx.addIssue({ code: 'custom', path: ['endTime'], ...zodMsg('validation.required') })
    if (v.category === 'order' && !v.orderLineId)
      ctx.addIssue({ code: 'custom', path: ['orderLineId'], ...zodMsg('validation.required') })
    if (v.startTime && v.endTime && v.endTime <= v.startTime)
      ctx.addIssue({ code: 'custom', path: ['endTime'], ...zodMsg('worktime.timeOrder') })
    else if (
      v.startTime &&
      v.endTime &&
      minutes(v.endTime) - minutes(v.startTime) <= v.breakMinutes
    )
      ctx.addIssue({ code: 'custom', path: ['breakMinutes'], ...zodMsg('worktime.breakTooLong') })
  })

const toEntryRequest = (v: z.output<typeof workEntrySchema>): Schemas['WorkEntryRequest'] => ({
  date: v.date,
  category: v.category,
  orderLineId: v.category === 'order' ? v.orderLineId || null : null,
  startTime: v.startTime,
  endTime: v.endTime,
  breakMinutes: v.breakMinutes,
  note: v.note.trim() || null,
})

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

export const MAX_WORK_ENTRIES = 300
export const MAX_WORK_FILES = 20

/** 画面の行のうち保存する行（空行を除く）の位置：后台のエラー（entries[k]）を画面の行に対応させる */
export const savedEntryIndexes = (entries: WorkEntryInput[]) =>
  entries.flatMap((e, i) => (isBlankEntry(e) ? [] : [i]))

export const workMonthFormSchema = z.object({
  version: z.number().nullable().optional(),
  entries: z
    .array(workEntrySchema)
    .transform((rows) => rows.filter((r) => !isBlankEntry(r)).map(toEntryRequest))
    .pipe(
      z
        .array(z.custom<Schemas['WorkEntryRequest']>())
        .max(MAX_WORK_ENTRIES, zodMsg('worktime.entriesMax', { count: MAX_WORK_ENTRIES })),
    ),
  files: z
    .array(z.custom<FileInfo>())
    .max(MAX_WORK_FILES, zodMsg('order.filesMax', { count: MAX_WORK_FILES }))
    .transform((files): string[] | null => files.map((f) => f.id))
    .optional(),
})
export type WorkMonthFormInput = z.input<typeof workMonthFormSchema>
export type WorkMonthFormValues = z.output<typeof workMonthFormSchema>
export type WorkEntryInput = z.input<typeof workEntrySchema>

/** 承認済みを差し戻す：理由は必須（本人に通知）。规则与后台 WorkReopenRequest 一致 */
export const workReopenSchema = z.object({
  version: z.number(),
  reason: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(500, zodMsg('validation.maxLength', { count: 500 })),
})
export type WorkReopenValues = z.output<typeof workReopenSchema>

// 编译期检查：枚举、表单与后台契约一致
export const _worktimeContract: [
  AssertEqual<WorkCategory, WorkEntry['category']>,
  AssertEqual<WorkMonthState, WorkMonth['status']>,
  AssertEqual<WorkMonthFormValues['entries'][number], Schemas['WorkEntryRequest']>,
  AssertEqual<WorkMonthFormValues, Schemas['WorkMonthRequest']>,
  AssertEqual<WorkReopenValues, Schemas['WorkReopenRequest']>,
] = [true, true, true, true, true]

export interface WorkMonthQuery extends Partial<PageParams> {
  /** 対象月 yyyy-MM（省略時は今月） */
  month?: string
  /** 部署（下位部署を含む） */
  deptId?: string
  status?: WorkMonthState
  /** 社員コード・氏名・カナ */
  keyword?: string
}
