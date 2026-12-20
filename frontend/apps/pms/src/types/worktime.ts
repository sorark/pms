import { z } from 'zod'
import type { AssertEqual, FileInfo, PageParams } from '@sorark/raku/core'
import { tr, zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'

/** 作業区分：受注明細の作業 / プロジェクト作業（受注明細を選ばない顧客プロジェクトの作業） / 待機 / 研修 / 社内開発 / 提案 / その他 */
export const WORK_KINDS = [
  'order',
  'project',
  'standby',
  'training',
  'internal',
  'proposal',
  'other',
] as const
/** 休暇：年休 / 半休 / 特別休暇 / 欠勤（時刻なし・作業時間 0。正社員・契約社員だけ） */
export const LEAVE_KINDS = ['paid_leave', 'half_paid_leave', 'special_leave', 'absence'] as const
export const WORK_CATEGORIES = [...WORK_KINDS, ...LEAVE_KINDS] as const
export type WorkCategory = (typeof WORK_CATEGORIES)[number]
export type WorkKind = (typeof WORK_KINDS)[number]
export type LeaveKind = (typeof LEAVE_KINDS)[number]
export const isLeave = (c?: string | null): c is LeaveKind => LEAVE_KINDS.includes(c as LeaveKind)
/** プロジェクトを指定する区分（社内開発は社内プロジェクト、プロジェクト作業・提案は顧客のプロジェクト。后台 WorkCategory.needsProject） */
export const needsProject = (c?: string | null) =>
  c === 'project' || c === 'internal' || c === 'proposal'
/** 一日を休む休暇（作業・他の休暇と併用できない）。半休は作業と併用できる */
export const isFullDayLeave = (c?: string | null) => isLeave(c) && c !== 'half_paid_leave'
/** 作業表の状態：未提出 / 承認中 / 差し戻し / 承認済み */
export const WORK_MONTH_STATES = ['open', 'pending', 'returned', 'approved'] as const
export type WorkMonthState = (typeof WORK_MONTH_STATES)[number]

/** 承認申請の種類（后台 WorkMonthApproval.TYPE） */
export const WORKTIME_APPROVAL_TYPE = 'worktime.month'

export type WorkMonth = Schemas['WorkMonthResponse']
export type WorkEntry = Schemas['WorkEntryResponse']
export type WorkAssignment = Schemas['WorkAssignment']
/** プロジェクト作業・社内開発・提案に選べるプロジェクト */
export type WorkProject = Schemas['WorkProject']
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

/** シフト表の行数の上限（シフト勤務の案件用） */
export const MAX_WORK_SHIFTS = 3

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

/** 時刻・備考・休暇のどれも入力していない行（画面に並べた日付の空行）：検査せず、保存しない */
export const isBlankEntry = (v: {
  leave?: string
  startTime?: string
  endTime?: string
  note?: string | null
}) => !v.leave && !v.startTime && !v.endTime && !v.note?.trim()

/**
 * 画面の行に作業があるか：終日の休暇でなく、休暇なし（空行以外）か半休で時刻を入れたとき。
 * 半休だけの行（時刻なし）は休暇だけを保存する
 */
export const hasWork = (v: { leave?: string; startTime?: string; endTime?: string }) =>
  !isFullDayLeave(v.leave) && (!v.leave || !!v.startTime || !!v.endTime)

/** 時刻（HH:mm、15 分単位） */
export const isQuarterTime = (v: string) =>
  /^([01]\d|2[0-3]):[0-5]\d$/.test(v) && Number(v.slice(3, 5)) % 15 === 0

/** 休憩時間帯のうち開始〜終了にかかる分（後台 WorkHours.breakMinutes と同じ）：休憩の初期値 */
export const breakMinutesOf = (
  start: string,
  end: string,
  breaks: { start: string; end: string }[],
) =>
  breaks.reduce(
    (sum, b) =>
      sum +
      Math.max(
        0,
        Math.min(minutes(end), minutes(b.end)) - Math.max(minutes(start), minutes(b.start)),
      ),
    0,
  )

/**
 * 画面の 1 行（1 日 1 行）：作業（作業区分・受注明細・時刻・休憩・シフト）と休暇（年休・半休など）。
 * 保存時は休暇と作業を別々の明細にする（后台は作業 1 日 1 件、休暇 1 日 1 件）。
 * 作業の規則は后台 WorkEntryRequest と一致（15 分単位・終了 > 開始・休憩 < 作業時間、受注明細は区分が order のとき必須）。
 * 空行（isBlankEntry）は検査しない。対象月・担当している明細は后台で検査し、該当する行の項目に表示する
 */
export const workEntrySchema = z
  .object({
    date: z.string().min(1, zodMsg('validation.required')),
    // 休日の空行・終日の休暇は区分なし（''）
    category: z.enum(WORK_KINDS).or(z.literal('')),
    leave: z.enum(LEAVE_KINDS).or(z.literal('')),
    orderLineId: z.string().nullable().optional(),
    projectId: z.string().nullable().optional(),
    startTime: z.string(),
    endTime: z.string(),
    breakMinutes: z.coerce.number().int().min(0).max(1440),
    note: z.string().max(200, zodMsg('validation.maxLength', { count: 200 })),
    /** シフト表の何番目（0 から）。残業・休憩の自動計算に使う */
    shift: z.coerce
      .number()
      .int()
      .min(0)
      .max(MAX_WORK_SHIFTS - 1),
  })
  .superRefine((v, ctx) => {
    if (isBlankEntry(v) || !hasWork(v)) return
    if (!v.category)
      ctx.addIssue({ code: 'custom', path: ['category'], message: tr('validation.required') })
    for (const key of ['startTime', 'endTime'] as const) {
      if (!v[key]) ctx.addIssue({ code: 'custom', path: [key], message: tr('validation.required') })
      else if (!isQuarterTime(v[key]))
        ctx.addIssue({ code: 'custom', path: [key], message: tr('worktime.timeFormat') })
    }
    if (v.category === 'order' && !v.orderLineId)
      ctx.addIssue({ code: 'custom', path: ['orderLineId'], message: tr('validation.required') })
    if (needsProject(v.category) && !v.projectId)
      ctx.addIssue({ code: 'custom', path: ['projectId'], message: tr('validation.required') })
    if (!isQuarterTime(v.startTime) || !isQuarterTime(v.endTime)) return
    if (v.endTime <= v.startTime)
      ctx.addIssue({ code: 'custom', path: ['endTime'], message: tr('worktime.timeOrder') })
    else if (minutes(v.endTime) - minutes(v.startTime) <= v.breakMinutes)
      ctx.addIssue({ code: 'custom', path: ['breakMinutes'], message: tr('worktime.breakTooLong') })
  })

type EntryOutput = z.output<typeof workEntrySchema>

/** 画面の 1 行 → 保存する明細（休暇、作業の順）。作業がなければ備考は休暇に付ける */
const toEntryRequests = (v: EntryOutput): Schemas['WorkEntryRequest'][] => {
  const work = hasWork(v)
  const note = v.note.trim() || null
  const entries: Schemas['WorkEntryRequest'][] = []
  if (v.leave)
    entries.push({
      date: v.date,
      category: v.leave,
      orderLineId: null,
      projectId: null,
      startTime: null,
      endTime: null,
      breakMinutes: null,
      note: work ? null : note,
      shift: null,
    })
  if (work)
    entries.push({
      date: v.date,
      category: v.category as WorkCategory,
      orderLineId: v.category === 'order' ? v.orderLineId || null : null,
      projectId: needsProject(v.category) ? v.projectId || null : null,
      startTime: v.startTime,
      endTime: v.endTime,
      breakMinutes: v.breakMinutes,
      note,
      shift: v.shift,
    })
  return entries
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))

export const MAX_WORK_ENTRIES = 300
export const MAX_WORK_FILES = 20

/**
 * 保存する明細（entries[k]）が画面のどの行のものか：后台のエラーを画面の行に対応させる。
 * leave は休暇の明細（エラーの category は画面の「休暇」列）
 */
export const savedEntryTargets = (rows: WorkEntryInput[]) =>
  rows.flatMap((r, row) =>
    isBlankEntry(r)
      ? []
      : [
          ...(r.leave ? [{ row, leave: true }] : []),
          ...(hasWork(r) ? [{ row, leave: false }] : []),
        ],
  )

/** 休憩時間帯（15 分単位の選択肢、終了 > 開始）。画面は 2 枠で、両方空の枠は保存しない */
export const workBreakSchema = z
  .object({ start: z.string(), end: z.string() })
  .superRefine((v, ctx) => {
    if (!v.start && !v.end) return
    if (!v.start)
      ctx.addIssue({ code: 'custom', path: ['start'], message: tr('validation.required') })
    if (!v.end) ctx.addIssue({ code: 'custom', path: ['end'], message: tr('validation.required') })
    if (v.start && v.end && v.end <= v.start)
      ctx.addIssue({ code: 'custom', path: ['end'], message: tr('worktime.timeOrder') })
  })
export const MAX_WORK_BREAKS = 2

/** 期間（HH:mm） */
export interface TimePeriod {
  start: string
  end: string
}

const overlapMinutes = (s1: number, e1: number, s2: number, e2: number) =>
  Math.max(0, Math.min(e1, e2) - Math.max(s1, s2))

/**
 * 平日の残業（分）：標準作業時間の外の時間 − そのうち休憩時間帯の分（作業時間を超えない）。
 * 与后台 WorkHours.overtimeMinutes 一致（画面の表示用。保存する値は后台で計算）
 */
export function overtimeMinutesOf(
  start: string,
  end: string,
  workMinutes: number,
  standard: TimePeriod,
  breaks: TimePeriod[],
) {
  const [s, e, S, E] = [start, end, standard.start, standard.end].map(minutes)
  const outside = e - s - overlapMinutes(s, e, S, E)
  let outsideBreaks = 0
  for (const b of breaks) {
    const bs = Math.max(s, minutes(b.start))
    const be = Math.min(e, minutes(b.end))
    if (be <= bs) continue
    outsideBreaks += be - bs - overlapMinutes(bs, be, S, E)
  }
  return Math.min(Math.max(outside - outsideBreaks, 0), Math.max(workMinutes, 0))
}

/** 休憩時間帯の並び：2 枠、重なり不可、両方空の枠は保存しない */
const workBreaksSchema = z
  .array(workBreakSchema)
  .max(MAX_WORK_BREAKS, zodMsg('worktime.breaksMax', { count: MAX_WORK_BREAKS }))
  .superRefine((rows, ctx) => {
    const sorted = rows
      .map((r, i) => ({ ...r, i }))
      .filter((r) => r.start && r.end)
      .sort((a, b) => a.start.localeCompare(b.start))
    for (let k = 1; k < sorted.length; k++)
      if (sorted[k].start < sorted[k - 1].end)
        ctx.addIssue({
          code: 'custom',
          path: [sorted[k].i, 'start'],
          message: tr('worktime.breakOverlap'),
        })
  })
  .transform((rows): Schemas['WorkBreakRequest'][] | null => rows.filter((r) => r.start && r.end))

/**
 * シフト表の 1 行：名称（任意）・標準作業時間（この時間外の作業が残業）・休憩時間帯 2 枠。
 * 规则与后台 WorkShiftRequest 一致（终了 > 开始、休憩は重ならない）
 */
export const workShiftSchema = z
  .object({
    name: z
      .string()
      .max(20, zodMsg('validation.maxLength', { count: 20 }))
      .transform((v): string | null => v.trim() || null)
      .optional(),
    start: z.string().min(1, zodMsg('validation.required')),
    end: z.string().min(1, zodMsg('validation.required')),
    breaks: workBreaksSchema.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.start && v.end && v.end <= v.start)
      ctx.addIssue({ code: 'custom', path: ['end'], message: tr('worktime.timeOrder') })
  })
export type WorkShiftInput = z.input<typeof workShiftSchema>

export const workMonthFormSchema = z.object({
  version: z.number().nullable().optional(),
  shifts: z
    .array(workShiftSchema)
    .min(1)
    .max(MAX_WORK_SHIFTS, zodMsg('worktime.shiftsMax', { count: MAX_WORK_SHIFTS }))
    .transform((v): Schemas['WorkShiftRequest'][] | null => v)
    .optional(),
  entries: z
    .array(workEntrySchema)
    .transform((rows) => rows.filter((r) => !isBlankEntry(r)).flatMap(toEntryRequests))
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
  AssertEqual<z.output<typeof workShiftSchema>, Schemas['WorkShiftRequest']>,
  AssertEqual<WorkReopenValues, Schemas['WorkReopenRequest']>,
] = [true, true, true, true, true, true]

export interface WorkMonthQuery extends Partial<PageParams> {
  /** 対象月 yyyy-MM（省略時は今月） */
  month?: string
  /** 部署（下位部署を含む） */
  deptId?: string
  status?: WorkMonthState
  /** 社員コード・氏名・カナ */
  keyword?: string
}
