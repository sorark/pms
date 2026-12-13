import {
  breakMinutesOf,
  hasWork,
  hhmm,
  isBlankEntry,
  isFullDayLeave,
  isLeave,
  MAX_WORK_ENTRIES,
  overtimeMinutesOf,
  WORK_KINDS,
  type WorkAssignment,
  type WorkProject,
  type WorkKind,
  type WorkEntry,
  type WorkEntryInput,
  type WorkMonth,
} from '@/types/worktime'

/** シフト（画面で入力中のもの、HH:mm）：標準作業時間と休憩時間帯 */
export interface RowShift {
  start?: string | null
  end?: string | null
  breaks?: { start: string; end: string }[] | null
}

/** 行を作るときに使う作業表の情報：担当の受注明細・その月の休日（土日以外）・シフト表 */
export interface RowContext {
  assignments: WorkAssignment[]
  projects: WorkProject[]
  holidays: ReadonlySet<string>
  shifts: RowShift[]
}

export const rowContext = (wm: WorkMonth): RowContext => ({
  assignments: wm.assignments,
  projects: wm.projects,
  holidays: new Set(wm.holidays.map((h) => h.date)),
  shifts: wm.shifts.map((s) => ({
    start: hhmm(s.start),
    end: hhmm(s.end),
    breaks: s.breaks.map((b) => ({ start: hhmm(b.start), end: hhmm(b.end) })),
  })),
})

/** 行のシフト（範囲外は 1 つ目） */
export const shiftOf = (shifts: RowShift[], no: unknown): RowShift =>
  shifts[Number(no) || 0] ?? shifts[0] ?? {}

/** シフトの有効な休憩時間帯（未入力・終了 ≤ 開始の枠は除く） */
export const validBreaks = (shift: RowShift) =>
  (shift.breaks ?? []).filter((b) => b.start && b.end && b.end > b.start)

/** 土日 */
export const isWeekend = (date: string) => {
  const d = new Date(`${date}T00:00:00`).getDay()
  return d === 0 || d === 6
}

/** 休日：土日と会社カレンダーの休日 */
export const isHoliday = (date: string, holidays: ReadonlySet<string>) =>
  isWeekend(date) || holidays.has(date)

/** その月の日付（yyyy-MM-dd）一覧 */
export const daysOf = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
}

/**
 * その日の空行（時刻・休憩は未入力、時刻を選ぶと休憩を休憩時間帯から計算する）。
 * 平日は作業区分を入れておく（担当の受注明細が 1 つならそれを、複数なら選んでもらう）。休日は区分も空
 */
export const blankEntry = (date: string, ctx: RowContext): WorkEntryInput => {
  const holiday = isHoliday(date, ctx.holidays)
  const { assignments } = ctx
  return {
    date,
    category: holiday ? '' : assignments.length ? 'order' : 'internal',
    leave: '',
    orderLineId: !holiday && assignments.length === 1 ? assignments[0].orderLineId : '',
    projectId: !holiday && !assignments.length ? onlyInternal(ctx) : '',
    startTime: '',
    endTime: '',
    breakMinutes: '',
    note: '',
    shift: '0',
  }
}

/** 社内プロジェクトが 1 つだけならその ID（社内開発の行に入れておく） */
const onlyInternal = (ctx: RowContext) => {
  const internal = ctx.projects.filter((p) => p.internal)
  return internal.length === 1 ? internal[0].id : ''
}

/**
 * 画面の行：その月の毎日を 1 行ずつ並べ、入力済みの日は休暇と作業を 1 行にまとめる（未入力の日は空行）。
 * 以前のデータで同じ日に作業が複数あるときは 2 つ目以降を別の行にする（保存時に后台がエラーにする）
 */
export const monthRows = (wm: WorkMonth): WorkEntryInput[] => {
  const ctx = rowContext(wm)
  return daysOf(wm.month).flatMap((date) => {
    const entries = wm.entries.filter((e) => e.date === date)
    const leave = entries.find((e) => isLeave(e.category))
    const works = entries.filter((e) => !isLeave(e.category))
    const blank = blankEntry(date, ctx)
    if (!entries.length) return [blank]
    const workRow = (e: WorkEntry | undefined): WorkEntryInput => ({
      ...blank,
      category: e
        ? (e.category as WorkEntryInput['category'])
        : isFullDayLeave(leave?.category)
          ? ''
          : blank.category,
      leave: '',
      orderLineId: e ? (e.orderLineId ?? '') : blank.orderLineId,
      projectId: e ? (e.projectId ?? '') : blank.projectId,
      startTime: e?.startTime ? hhmm(e.startTime) : '',
      endTime: e?.endTime ? hhmm(e.endTime) : '',
      breakMinutes: e ? String(e.breakMinutes) : '',
      note: e?.note ?? '',
      shift: String(e?.shift ?? 0),
    })
    const [first, ...rest] = works
    const row = workRow(first)
    if (leave) {
      row.leave = leave.category as WorkEntryInput['leave']
      if (!first) row.note = leave.note ?? ''
    }
    return [row, ...rest.map(workRow)]
  })
}

/** 日付・開始時刻の順（同じ日の休暇・空行は後ろ） */
export const byDate = (a: WorkEntryInput, b: WorkEntryInput) =>
  `${a.date} ${a.startTime || '99'}`.localeCompare(`${b.date} ${b.startTime || '99'}`)

/** AI が読み取った時刻（9:00 / 09:00 / 9時 など）を HH:mm に。読めなければ空 */
const timeOf = (v: unknown) => {
  const m = /^(\d{1,2})(?:[:：時](\d{2})?)?/.exec(String(v ?? '').trim())
  if (!m) return ''
  const h = Number(m[1])
  const min = Number(m[2] ?? 0)
  return h <= 23 && min <= 59 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : ''
}

/**
 * 作業報告書などから読み取った行を画面の行に反映する：同じ日の空行を置き換える（作業を入力済みの日はそのまま）。
 * 対象月以外の日付・時刻のない行は使わない。休憩が読めないときは休憩時間帯から計算する
 */
export function mergeReadRows(
  current: WorkEntryInput[],
  read: Record<string, unknown>[],
  month: string,
  ctx: RowContext,
): { rows: WorkEntryInput[]; count: number } {
  const rows = [...current]
  let count = 0
  for (const r of read) {
    const date = typeof r.date === 'string' ? r.date : ''
    const startTime = timeOf(r.startTime)
    const endTime = timeOf(r.endTime)
    if (!date.startsWith(`${month}-`) || !startTime || !endTime || endTime <= startTime) continue
    const base = blankEntry(date, ctx)
    const category: WorkKind = WORK_KINDS.includes(r.category as WorkKind)
      ? (r.category as WorkKind)
      : ctx.assignments.length
        ? 'order'
        : 'internal'
    const breakMinutes = Number(r.breakMinutes)
    const entry: WorkEntryInput = {
      ...base,
      category,
      orderLineId:
        category === 'order' && ctx.assignments.length === 1 ? ctx.assignments[0].orderLineId : '',
      projectId: category === 'internal' ? onlyInternal(ctx) : '',
      startTime,
      endTime,
      breakMinutes:
        r.breakMinutes != null && Number.isInteger(breakMinutes) && breakMinutes >= 0
          ? String(breakMinutes)
          : String(breakMinutesOf(startTime, endTime, validBreaks(shiftOf(ctx.shifts, 0)))),
      note: typeof r.note === 'string' ? r.note.slice(0, 200) : '',
    }
    // 1 日 1 行：空行は置き換え、半休だけの行には作業を入れる。作業を入力済みの日は変えない
    const at = rows.findIndex((e) => e.date === date)
    if (at < 0) rows.push(entry)
    else if (isBlankEntry(rows[at])) rows[at] = entry
    else if (!hasWork(rows[at]) && !isFullDayLeave(rows[at].leave))
      rows[at] = { ...entry, leave: rows[at].leave, note: entry.note || rows[at].note }
    else continue
    count++
  }
  return { rows: rows.sort(byDate).slice(0, MAX_WORK_ENTRIES), count }
}

/** 時刻（HH:mm）→ 分 */
const toMinutes = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5))

/**
 * 行の勤務時間・残業（分）：時刻が揃った作業の行だけ（休暇・未入力は null）。残業は行のシフトの標準作業時間の外、休日の作業は残業ではなく休日出勤。
 * 画面の表示用（保存する値は后台で計算、計算は后台 WorkHours と同じ）
 */
export function rowTimes(
  entry: WorkEntryInput | undefined,
  shifts: RowShift[],
  holidays: ReadonlySet<string>,
) {
  if (!entry || !hasWork(entry) || !entry.startTime || !entry.endTime) return null
  if (!/^\d{2}:\d{2}$/.test(entry.startTime) || !/^\d{2}:\d{2}$/.test(entry.endTime)) return null
  if (entry.endTime <= entry.startTime) return null
  const work =
    toMinutes(entry.endTime) - toMinutes(entry.startTime) - Number(entry.breakMinutes || 0)
  if (work <= 0) return null
  const holiday = isHoliday(entry.date, holidays)
  const standard = shiftOf(shifts, entry.shift)
  const overtime =
    holiday || !standard.start || !standard.end
      ? 0
      : overtimeMinutesOf(
          entry.startTime,
          entry.endTime,
          work,
          { start: standard.start, end: standard.end },
          validBreaks(standard),
        )
  return { work, overtime, holiday }
}

/** 入力中の合計：勤務日数（平日）・休日出勤日数・勤務時間（休日を含む全作業）・残業（分） */
export function liveTotals(
  entries: WorkEntryInput[],
  shifts: RowShift[],
  holidays: ReadonlySet<string>,
) {
  const workDays = new Set<string>()
  const holidayDays = new Set<string>()
  let work = 0
  let overtime = 0
  for (const e of entries) {
    const r = rowTimes(e, shifts, holidays)
    if (!r) continue
    ;(r.holiday ? holidayDays : workDays).add(e.date)
    work += r.work
    overtime += r.overtime
  }
  return { workDays: workDays.size, holidayDays: holidayDays.size, work, overtime }
}
