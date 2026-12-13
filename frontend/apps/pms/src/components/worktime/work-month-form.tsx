import { CalendarPlusIcon } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Controller, get, useFormContext, type UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'
import { ApiError, cn, uploadFile, type FileInfo } from '@sorark/raku/core'
import {
  FileUpload,
  OptionSelect,
  SchemaForm,
  type FieldConfig,
  type ListAiRows,
  type ListItemField,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { useWorkMonthActions } from '@/services/worktime'
import {
  BREAK_OPTIONS,
  breakMinutesOf,
  hhmm,
  isBlankEntry,
  isLeave,
  MAX_WORK_BREAKS,
  MAX_WORK_ENTRIES,
  MAX_WORK_FILES,
  savedEntryIndexes,
  TIME_OPTIONS,
  workMonthFormSchema,
  type WorkEntryInput,
  type WorkMonth,
  type WorkMonthFormInput,
} from '@/types/worktime'
import { useWorktimeLabels } from './use-worktime-labels'
import {
  blankEntry,
  byDate,
  daysOf,
  isHoliday,
  liveTotals,
  mergeReadRows,
  monthRows,
  rowContext,
  rowTimes,
  type RowContext,
} from './work-month-rows'

const timeOptions = TIME_OPTIONS.map((v) => ({ value: v, label: v }))
const breakOptions = BREAK_OPTIONS.map((v) => ({ value: String(v), label: String(v) }))

type Form = UseFormReturn<WorkMonthFormInput, unknown, unknown>

/** 画面で入力中の休憩時間帯（未入力・終了 ≤ 開始の行は除く） */
const breaksOf = (form: Form) =>
  (form.getValues('breaks') ?? []).filter((b) => b.start && b.end && b.end > b.start)

/** 行を作るときの情報（休憩時間帯は画面で入力中のもの） */
const contextOf = (wm: WorkMonth, form: Form): RowContext => ({
  ...rowContext(wm),
  breaks: breaksOf(form),
})

/** 標準の作業（平日一括入力）：標準作業時間、休憩は休憩時間帯から */
const standardEntry = (date: string, ctx: RowContext, form: Form): WorkEntryInput => {
  const startTime = form.getValues('standardStart') || '09:00'
  const endTime = form.getValues('standardEnd') || '18:00'
  return {
    ...blankEntry(date, ctx),
    startTime,
    endTime,
    breakMinutes: String(breakMinutesOf(startTime, endTime, ctx.breaks)),
  }
}

/**
 * 明細の入力（その月の毎日を並べた表、空行は保存しない）。時刻・休憩は 15 分単位の選択肢。
 * 上に標準作業時間（この時間外が残業）と休憩時間帯：時刻を選ぶと休憩を休憩時間帯から計算する（その後は手で変えられる）
 */
export function WorkMonthForm({
  wm,
  standardSlot,
  onDone,
}: {
  wm: WorkMonth
  /** 標準作業時間・休憩時間帯の入力欄を描画する場所（上のカード）。ないときはフォームの下部に出す */
  standardSlot?: HTMLElement | null
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { f, workOptions, leaveOptions, dateLabel } = useWorktimeLabels()
  const { save } = useWorkMonthActions()
  const [totalsSlot, setTotalsSlot] = useState<HTMLDivElement | null>(null)
  const assignments = wm.assignments
  const holidays = new Set(wm.holidays.map((h) => h.date))
  const holidayNames = new Map(wm.holidays.map((h) => [h.date, h.name]))
  const lineOptions = assignments.map((a) => ({
    value: a.orderLineId,
    label: `${a.orderNumber} ${a.item}（${a.partnerName}）`,
  }))

  const itemFields: ListItemField<WorkEntryInput>[] = [
    {
      name: 'date',
      label: f.date,
      width: '7.5rem',
      // 日付は画面で並べたもの（同じ日の 2 行目は行の複製で追加する）
      render: (field) => {
        const date = String(field.value)
        return (
          <span
            className={cn(
              'inline-flex h-9 items-center text-sm whitespace-nowrap tabular-nums',
              isHoliday(date, holidays) && 'text-destructive',
            )}
            title={holidayNames.get(date)}
          >
            {dateLabel(date)}
          </span>
        )
      },
    },
    {
      name: 'category',
      label: f.category,
      type: 'select',
      // 休暇は正社員・契約社員だけ
      options: wm.leaveAllowed ? [...workOptions, ...leaveOptions] : workOptions,
      emptyLabel: '—',
      width: '8rem',
    },
    {
      name: 'orderLineId',
      label: f.orderLine,
      type: 'select',
      options: lineOptions,
      hidden: (row) => row.category !== 'order',
      width: '16rem',
    },
    {
      name: 'startTime',
      label: f.startTime,
      type: 'select',
      options: timeOptions,
      emptyLabel: '—',
      disabled: (row) => isLeave(row.category),
      width: '7.5rem',
    },
    {
      name: 'endTime',
      label: f.endTime,
      type: 'select',
      options: timeOptions,
      emptyLabel: '—',
      disabled: (row) => isLeave(row.category),
      width: '7.5rem',
    },
    {
      name: 'breakMinutes',
      label: f.breakMinutes,
      type: 'select',
      options: breakOptions,
      emptyLabel: '—',
      disabled: (row) => isLeave(row.category),
      width: '6.5rem',
    },
    // 表示だけ（保存する値は后台で計算）：勤務時間 = 終了 − 開始 − 休憩、残業 = 標準作業時間の外
    {
      name: 'workHours',
      label: t('worktime.workHours'),
      width: '5rem',
      render: (field) => <RowTimeCell name={field.name} holidays={holidays} kind="work" />,
    },
    {
      name: 'overtime',
      label: f.overtimeHours,
      width: '4.5rem',
      render: (field) => <RowTimeCell name={field.name} holidays={holidays} kind="overtime" />,
    },
    { name: 'note', label: f.note, width: '12rem' },
  ]

  // AI 読み取り：作業報告書（PDF・画像・Excel）から日ごとの時刻を読み、ファイルは添付として保存する
  const aiRows: ListAiRows = {
    context: t('worktime.aiContext', { month: wm.month }),
    fields: [
      { name: 'date', label: f.date, kind: 'date' },
      { name: 'startTime', label: f.startTime, kind: 'text', description: 'HH:mm (24-hour)' },
      { name: 'endTime', label: f.endTime, kind: 'text', description: 'HH:mm (24-hour)' },
      { name: 'breakMinutes', label: f.breakMinutes, kind: 'number', description: 'minutes' },
      {
        name: 'category',
        label: f.category,
        kind: 'select',
        description: t('worktime.aiCategoryHint'),
        options: workOptions,
      },
      { name: 'note', label: f.note, kind: 'text' },
    ],
    apply: async (read, { form, file }) => {
      const current = form.getValues('entries') as WorkEntryInput[]
      const { rows, count } = mergeReadRows(current, read, wm.month, contextOf(wm, form as Form))
      if (rows.length === current.length) {
        // 行数不变时只更新读取到的行（整体替换会使所有行重新生成，行多时很慢）
        rows.forEach((row, i) => {
          if (row !== current[i]) form.setValue(`entries.${i}`, row, { shouldDirty: true })
        })
      } else {
        form.setValue('entries', rows, { shouldDirty: true })
      }
      if (file) {
        const files = (form.getValues('files') ?? []) as FileInfo[]
        if (!files.some((x) => x.name === file.name && x.size === file.size)) {
          const uploaded = await uploadFile(file)
          form.setValue('files', [...files, uploaded], { shouldDirty: true })
        }
      }
      return count
    },
  }

  const fields: FieldConfig<WorkMonthFormInput>[] = [
    {
      name: 'entries',
      label: t('worktime.title'),
      type: 'list',
      itemFields: itemFields as ListItemField[],
      addable: false,
      maxItems: MAX_WORK_ENTRIES,
      // 一ヶ月分の表は内部でスクロール（見出しは固定）
      listMaxHeight: '65vh',
      description: t('worktime.rowsHint'),
      aiRows,
    },
    {
      name: 'files',
      label: t('worktime.files'),
      span: 2,
      description: t('worktime.filesHint'),
      render: (field) => (
        <FileUpload
          value={field.value as FileInfo[]}
          onChange={field.onChange}
          maxCount={MAX_WORK_FILES}
          multiple
        />
      ),
    },
  ]
  const defaultValues: WorkMonthFormInput = {
    version: wm.id ? wm.version : null,
    standardStart: hhmm(wm.standardStart),
    standardEnd: hhmm(wm.standardEnd),
    // 休憩時間帯は 2 枠（空の枠は保存しない）
    breaks: Array.from({ length: MAX_WORK_BREAKS }, (_, i) => {
      const b = wm.breaks[i]
      return b ? { start: hhmm(b.start), end: hhmm(b.end) } : { start: '', end: '' }
    }),
    entries: monthRows(wm),
    files: wm.files,
  }

  return (
    <Card className="pb-0">
      <CardContent>
        {/* 入力中の合計（フォームの中で計算して、表の上に表示） */}
        <div ref={setTotalsSlot} />
        <SchemaForm
          schema={workMonthFormSchema}
          fields={fields}
          columns={2}
          defaultValues={defaultValues}
          confirmLeave
          onSubmit={async (values, form) => {
            const saved = savedEntryIndexes(form.getValues('entries'))
            try {
              await save.mutateAsync({ employeeId: wm.employeeId, month: wm.month, data: values })
            } catch (e) {
              // 后台のエラー（entries[k]：空行を除いた位置）を画面の行に対応させる
              if (e instanceof ApiError && e.fieldErrors)
                e.fieldErrors = Object.fromEntries(
                  Object.entries(e.fieldErrors).map(([k, v]) => [
                    k.replace(
                      /^entries\[(\d+)]/,
                      (_, i: string) => `entries[${saved[Number(i)] ?? i}]`,
                    ),
                    v,
                  ]),
                )
              throw e
            }
            toast.success(t('worktime.saved'))
            onDone()
          }}
          footer={(form) => (
            <Footer
              form={form}
              wm={wm}
              standardSlot={standardSlot}
              totalsSlot={totalsSlot}
              onCancel={onDone}
            />
          )}
        />
      </CardContent>
    </Card>
  )
}

/**
 * 入力に合わせて行を整える：時刻を選んだら休憩を休憩時間帯から計算し、休暇にしたら時刻・休憩を消す。
 * （利用者の操作だけ。AI 読み取り・一括入力は自分で計算する）
 */
function useRowAutofill(form: Form) {
  useEffect(() => {
    const { unsubscribe } = form.watch((values, { name, type }) => {
      if (type !== 'change' || !name) return
      const m = /^entries\.(\d+)\.(startTime|endTime|category)$/.exec(name)
      if (!m) return
      const i = Number(m[1])
      const row = values.entries?.[i]
      if (!row) return
      if (m[2] === 'category') {
        if (isLeave(row.category))
          for (const key of ['startTime', 'endTime', 'breakMinutes'] as const)
            form.setValue(`entries.${i}.${key}`, '', { shouldDirty: true })
        return
      }
      if (row.startTime && row.endTime && row.endTime > row.startTime)
        form.setValue(
          `entries.${i}.breakMinutes`,
          String(breakMinutesOf(row.startTime, row.endTime, breaksOf(form))),
          { shouldDirty: true },
        )
    })
    return unsubscribe
  }, [form])
}

function Footer({
  form,
  wm,
  standardSlot,
  totalsSlot,
  onCancel,
}: {
  form: Form
  wm: WorkMonth
  standardSlot?: HTMLElement | null
  totalsSlot?: HTMLElement | null
  onCancel: () => void
}) {
  const { t } = useTranslation()
  useRowAutofill(form)
  return (
    <>
      {/* フォームの context の中で描画し、表示は上のカードへ */}
      {standardSlot && createPortal(<StandardTimes wm={wm} />, standardSlot)}
      {totalsSlot && createPortal(<LiveTotals wm={wm} />, totalsSlot)}
      <div className="sticky bottom-0 z-10 -mx-6 flex flex-wrap items-center gap-2 rounded-b-xl border-t bg-card px-6 py-3">
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {t('common.save')}
          </Button>
        </div>
      </div>
    </>
  )
}

/** 時刻の選択（15 分単位）。ラベルは画面読み上げ用 */
function TimeSelect({
  name,
  label,
  clearable = false,
}: {
  name: string
  label: string
  /** 空にできる（休憩時間帯の 2 枠目など） */
  clearable?: boolean
}) {
  const id = useId()
  const { control, formState } = useFormContext<WorkMonthFormInput>()
  const invalid = !!get(formState.errors, name)
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Controller
        control={control}
        name={name as 'standardStart'}
        render={({ field }) => (
          <OptionSelect
            id={id}
            value={field.value ?? ''}
            onChange={(v) => field.onChange(v ?? '')}
            onBlur={field.onBlur}
            options={timeOptions}
            placeholder={clearable ? '—' : undefined}
            emptyLabel={clearable ? '—' : undefined}
            className={cn('w-24', invalid && 'border-destructive')}
          />
        )}
      />
    </>
  )
}

/** 標準作業時間と休憩時間帯（2 枠を縦に並べる）、右端に平日一括入力 */
function StandardTimes({ wm }: { wm: WorkMonth }) {
  const { t } = useTranslation()
  const { f } = useWorktimeLabels()
  const form = useFormContext<WorkMonthFormInput>() as unknown as Form
  const errors = form.formState.errors
  const messages = [
    'standardStart',
    'standardEnd',
    'breaks',
    ...Array.from({ length: MAX_WORK_BREAKS }, (_, i) => [
      `breaks.${i}.start`,
      `breaks.${i}.end`,
    ]).flat(),
  ]
    .map((n) => (get(errors, n) as { message?: string } | undefined)?.message)
    .filter((m): m is string => !!m)
  return (
    <div className="space-y-2 border-t pt-3" data-testid="worktime-standard">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">{f.standard}</span>
          <TimeSelect name="standardStart" label={t('worktime.standardStart')} />
          <span className="text-muted-foreground">〜</span>
          <TimeSelect name="standardEnd" label={t('worktime.standardEnd')} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{f.breaks}</span>
          {Array.from({ length: MAX_WORK_BREAKS }, (_, i) => (
            <div key={i} className="flex items-center gap-2">
              <TimeSelect
                name={`breaks.${i}.start`}
                label={`${f.breaks} ${i + 1} ${f.startTime}`}
                clearable
              />
              <span className="text-muted-foreground">〜</span>
              <TimeSelect
                name={`breaks.${i}.end`}
                label={`${f.breaks} ${i + 1} ${f.endTime}`}
                clearable
              />
            </div>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          className="md:ml-auto"
          title={t('worktime.fillWeekdaysHint')}
          onClick={() => fillWeekdays(wm, form)}
        >
          <CalendarPlusIcon />
          {t('worktime.fillWeekdays')}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {t('worktime.standardHint')}。{t('worktime.breaksHint')}
      </p>
      {messages.length > 0 && (
        <p className="text-sm text-destructive">{[...new Set(messages)].join('・')}</p>
      )}
    </div>
  )
}

/** 未入力の平日（空行だけの日、休日を除く）を標準作業時間の作業にする。空行を削除してしまった平日も補う */
function fillWeekdays(wm: WorkMonth, form: Form) {
  const ctx = contextOf(wm, form)
  const workday = (d: string) => !isHoliday(d, ctx.holidays)
  const current = form.getValues('entries')
  const filled = new Set(current.filter((e) => !isBlankEntry(e)).map((e) => e.date))
  const next = current.map((e) =>
    isBlankEntry(e) && workday(e.date) && !filled.has(e.date)
      ? standardEntry(e.date, ctx, form)
      : e,
  )
  const present = new Set(next.map((e) => e.date))
  const added = daysOf(wm.month)
    .filter((d) => workday(d) && !present.has(d))
    .map((d) => standardEntry(d, ctx, form))
  form.setValue('entries', [...next, ...added].sort(byDate).slice(0, MAX_WORK_ENTRIES), {
    shouldDirty: true,
  })
}

const hoursOf = (minutes: number) => String(Math.round((minutes / 60) * 100) / 100)

/** 行の勤務時間・残業（時間）。休暇・未入力の行と 0 は表示しない */
function RowTimeCell({
  name,
  holidays,
  kind,
}: {
  name: string
  holidays: ReadonlySet<string>
  kind: 'work' | 'overtime'
}) {
  const row = name.replace(/\.(workHours|overtime)$/, '')
  const form = useFormContext<WorkMonthFormInput>()
  // 本行・標準作業時間・休憩時間帯の変更で再計算する。useWatch は watch のコールバック内の setValue（休憩の自動計算）を
  // 受け取らないので、watch で購読する
  const [, setTick] = useState(0)
  useEffect(() => {
    const { unsubscribe } = form.watch((_, { name: changed }) => {
      if (
        !changed ||
        changed === 'entries' ||
        changed.startsWith(`${row}.`) ||
        changed.startsWith('standard') ||
        changed.startsWith('breaks')
      )
        setTick((n) => n + 1)
    })
    return unsubscribe
  }, [form, row])
  const entry = form.getValues(row as 'entries.0') as WorkEntryInput | undefined
  const { standardStart: start, standardEnd: end, breaks } = form.getValues()
  const times = rowTimes(entry, { start, end, breaks }, holidays)
  const minutes = times?.[kind] ?? 0
  return (
    <span
      className="inline-flex h-9 items-center text-sm tabular-nums"
      data-testid={kind === 'work' ? 'work-hours-cell' : 'overtime-cell'}
    >
      {minutes > 0 ? hoursOf(minutes) : ''}
    </span>
  )
}

/** 入力中の合計：勤務日数・休日出勤日数・勤務時間・残業（入力に合わせて再計算） */
function LiveTotals({ wm }: { wm: WorkMonth }) {
  const { t } = useTranslation()
  const form = useFormContext<WorkMonthFormInput>()
  // どの項目の変更（休憩の自動計算・一括入力・AI 読み取りを含む）でも再計算する
  const [, setTick] = useState(0)
  useEffect(() => {
    const { unsubscribe } = form.watch(() => setTick((n) => n + 1))
    return unsubscribe
  }, [form])
  const { entries, standardStart: start, standardEnd: end, breaks } = form.getValues()
  const holidays = rowContext(wm).holidays
  const totals = liveTotals(entries ?? [], { start, end, breaks }, holidays)
  const items = [
    [t('worktime.liveWorkDays'), t('worktime.daysUnit', { count: totals.workDays })],
    [t('worktime.liveHolidayDays'), t('worktime.daysUnit', { count: totals.holidayDays })],
    [t('worktime.workHours'), t('worktime.hoursUnit', { hours: hoursOf(totals.work) })],
    [
      t('worktime.fields.overtimeHours'),
      t('worktime.hoursUnit', { hours: hoursOf(totals.overtime) }),
    ],
  ]
  return (
    <dl
      className="mb-4 grid grid-cols-2 gap-3 rounded-md border bg-muted/40 px-4 py-3 md:grid-cols-4"
      data-testid="worktime-live-totals"
      aria-live="polite"
    >
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-lg font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
