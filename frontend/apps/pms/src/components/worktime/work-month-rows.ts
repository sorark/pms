import {
  breakMinutesOf,
  hhmm,
  isBlankEntry,
  isLeave,
  MAX_WORK_ENTRIES,
  overtimeMinutesOf,
  WORK_CATEGORIES,
  type WorkAssignment,
  type WorkCategory,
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
  holidays: ReadonlySet<string>
  shifts: RowShift[]
}

export const rowContext = (wm: WorkMonth): RowContext => ({
  assignments: wm.assignments,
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
    orderLineId: !holiday && assignments.length === 1 ? assignments[0].orderLineId : '',
    startTime: '',
    endTime: '',
    breakMinutes: '',
    note: '',
    shift: '0',
  }
}

/** 画面の行：その月の毎日を並べ、入力済みの日はその明細、未入力の日は空行 */
export const monthRows = (wm: WorkMonth): WorkEntryInput[] => {
  const ctx = rowContext(wm)
  return daysOf(wm.month).flatMap((date) => {
    const entries = wm.entries.filter((e) => e.date === date)
    if (!entries.length) return [blankEntry(date, ctx)]
    return entries.map((e) => ({
      date: e.date,
      category: e.category,
      orderLineId: e.orderLineId ?? '',
      startTime: e.startTime ? hhmm(e.startTime) : '',
      endTime: e.endTime ? hhmm(e.endTime) : '',
      breakMinutes: isLeave(e.category) ? '' : String(e.breakMinutes),
      note: e.note ?? '',
      shift: String(e.shift),
    }))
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
 * 作業報告書などから読み取った行を画面の行に反映する：同じ日の空行を置き換え、入力済みの日は行を追加する。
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
    const category =
      WORK_CATEGORIES.includes(r.category as WorkCategory) && !isLeave(r.category as string)
        ? (r.category as WorkCategory)
        : ctx.assignments.length
          ? 'order'
          : 'internal'
    const breakMinutes = Number(r.breakMinutes)
    const entry: WorkEntryInput = {
      ...base,
      category,
      orderLineId:
        category === 'order' && ctx.assignments.length === 1 ? ctx.assignments[0].orderLineId : '',
      startTime,
      endTime,
      breakMinutes:
        r.breakMinutes != null && Number.isInteger(breakMinutes) && breakMinutes >= 0
          ? String(breakMinutes)
          : String(breakMinutesOf(startTime, endTime, validBreaks(shiftOf(ctx.shifts, 0)))),
      note: typeof r.note === 'string' ? r.note.slice(0, 200) : '',
    }
    const blank = rows.findIndex((e) => e.date === date && isBlankEntry(e))
    if (blank >= 0) rows[blank] = entry
    else rows.push(entry)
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
  if (!entry || isLeave(entry.category) || !entry.startTime || !entry.endTime) return null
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
