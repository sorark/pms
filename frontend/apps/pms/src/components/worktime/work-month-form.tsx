import { CalendarPlusIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { memo, useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import {
  Controller,
  get,
  useController,
  useFieldArray,
  useFormContext,
  useFormState,
  useWatch,
  type UseFormReturn,
} from 'react-hook-form'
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
  isFullDayLeave,
  isQuarterTime,
  MAX_WORK_BREAKS,
  needsProject,
  MAX_WORK_ENTRIES,
  MAX_WORK_FILES,
  MAX_WORK_SHIFTS,
  savedEntryTargets,
  TIME_OPTIONS,
  workMonthFormSchema,
  type WorkEntryInput,
  type WorkMonth,
  type WorkMonthFormInput,
  type WorkProject,
  type WorkShiftInput,
} from '@/types/worktime'
import { StatTiles } from './stat-tiles'
import { TimeInput } from './time-input'
import { useWorktimeLabels } from './use-worktime-labels'
import { selectColumnWidth } from './column-width'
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
  shiftOf,
  validBreaks,
  type RowContext,
  type RowShift,
} from './work-month-rows'

const timeOptions = TIME_OPTIONS.map((v) => ({ value: v, label: v }))
const breakOptions = BREAK_OPTIONS.map((v) => ({ value: String(v), label: String(v) }))

type Form = UseFormReturn<WorkMonthFormInput, unknown, unknown>

/** 画面で入力中のシフト表 */
const shiftsOf = (form: Form): RowShift[] => (form.getValues('shifts') ?? []) as RowShift[]

/** 行を作るときの情報（シフト表は画面で入力中のもの） */
const contextOf = (wm: WorkMonth, form: Form): RowContext => ({
  ...rowContext(wm),
  shifts: shiftsOf(form),
})

/** 標準の作業（平日一括入力）：1 つ目のシフトの標準作業時間、休憩は休憩時間帯から */
const standardEntry = (date: string, ctx: RowContext): WorkEntryInput => {
  const shift = shiftOf(ctx.shifts, 0)
  const startTime = shift.start || '09:00'
  const endTime = shift.end && shift.end > startTime ? shift.end : '18:00'
  return {
    ...blankEntry(date, ctx),
    startTime,
    endTime,
    breakMinutes: String(breakMinutesOf(startTime, endTime, validBreaks(shift))),
  }
}

/** 休憩時間帯は 2 枠（空の枠は保存しない） */
const shiftInput = (s?: {
  name?: string | null
  start: string
  end: string
  breaks: { start: string; end: string }[]
}): WorkShiftInput => ({
  name: s?.name ?? '',
  start: s ? hhmm(s.start) : '09:00',
  end: s ? hhmm(s.end) : '18:00',
  breaks: Array.from({ length: MAX_WORK_BREAKS }, (_, i) => {
    const b = s?.breaks[i]
    return b ? { start: hhmm(b.start), end: hhmm(b.end) } : { start: '', end: '' }
  }),
})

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
  const { f, workOptions, leaveOptions, dateLabel, shiftTitle } = useWorktimeLabels()
  const { save } = useWorkMonthActions()
  const [totalsSlot, setTotalsSlot] = useState<HTMLDivElement | null>(null)
  // シフト表の名称（シフトが 1 つなら明細のシフト列を出さない。列幅は最長の名称に合わせる）。フォームの中の Footer から受け取る
  const [shiftTitles, setShiftTitles] = useState(() =>
    (wm.shifts.length ? wm.shifts : [null]).map((s, i) => shiftTitle(s?.name, i)),
  )
  const shiftCount = shiftTitles.length
  const assignments = wm.assignments
  const holidays = new Set(wm.holidays.map((h) => h.date))
  const holidayNames = new Map(wm.holidays.map((h) => [h.date, h.name]))
  const lineOptions = assignments.map((a) => ({
    value: a.orderLineId,
    // 表の幅に収めるため顧客名は付けない（受注番号と品目）
    label: `${a.orderNumber} ${a.item}`,
  }))

  // 下拉框の列はいちばん長い選択肢が切れない幅（作業内容は残りの幅）
  const widths = {
    category: selectColumnWidth(['—', ...workOptions.map((o) => o.label)]),
    leave: selectColumnWidth(['—', ...leaveOptions.map((o) => o.label)]),
    target: selectColumnWidth([
      t('common.pleaseSelect'),
      ...lineOptions.map((o) => o.label),
      ...wm.projects.map((p) => p.name),
    ]),
    shift: selectColumnWidth(shiftTitles),
    breakMinutes: selectColumnWidth(['—', ...breakOptions.map((o) => o.label)]),
  }

  const itemFields: ListItemField<WorkEntryInput>[] = [
    {
      name: 'date',
      label: f.date,
      width: '5.5rem',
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
      options: workOptions,
      emptyLabel: '—',
      // 終日の休暇の日は作業なし
      disabled: (row) => isFullDayLeave(row.leave),
      disabledValue: '',
      width: widths.category,
    },
    // 休暇は正社員・契約社員だけ。休日は不可
    ...(wm.leaveAllowed
      ? [
          {
            name: 'leave',
            label: f.leave,
            type: 'select',
            options: leaveOptions,
            emptyLabel: '—',
            disabled: (row) => isHoliday(String(row.date), holidays),
            width: widths.leave,
          } satisfies ListItemField<WorkEntryInput>,
        ]
      : []),
    // 受注作業は受注明細、プロジェクト作業・社内開発・提案はプロジェクト（区分でどちらか一方なので 1 列にまとめる）
    {
      name: 'orderLineId',
      label: f.target,
      hidden: (row) => row.category !== 'order' && !needsProject(row.category),
      width: widths.target,
      render: (field) => (
        <WorkTargetSelect field={field} lineOptions={lineOptions} projects={wm.projects} />
      ),
    },
    // シフト（シフト表の行）：選んだシフトで残業・休憩を計算する。シフトが 1 つのときは選ぶものがないので列を出さない
    ...(shiftCount > 1
      ? [
          {
            name: 'shift',
            label: f.shift,
            width: widths.shift,
            render: (field) => <ShiftSelect field={field} shiftTitle={shiftTitle} />,
          } satisfies ListItemField<WorkEntryInput>,
        ]
      : []),
    // 時刻は直接入力（9・930・18:00 など、↑↓ で 15 分ずつ）
    ...(['startTime', 'endTime'] as const).map(
      (name) =>
        ({
          name,
          label: name === 'startTime' ? f.startTime : f.endTime,
          disabled: (row) => isFullDayLeave(row.leave),
          disabledValue: '',
          width: '4.75rem',
          render: (field) => <RowTimeInput field={field} />,
        }) satisfies ListItemField<WorkEntryInput>,
    ),
    {
      name: 'breakMinutes',
      label: f.breakMinutes,
      type: 'select',
      options: breakOptions,
      emptyLabel: '—',
      disabled: (row) => isFullDayLeave(row.leave),
      disabledValue: '',
      // 3 桁（120 など）まで切れずに見える幅
      width: widths.breakMinutes,
    },
    // 表示だけ（保存する値は后台で計算）：勤務時間 = 終了 − 開始 − 休憩、残業 = 標準作業時間の外
    {
      name: 'workHours',
      label: t('worktime.workHours'),
      width: '4rem',
      render: (field) => <RowTimeCell name={field.name} holidays={holidays} kind="work" />,
    },
    {
      name: 'overtime',
      label: f.overtimeHours,
      width: '3.5rem',
      render: (field) => <RowTimeCell name={field.name} holidays={holidays} kind="overtime" />,
    },
    // 作業内容は短めの固定幅（表が広いときの余りは他の列に配られる）
    { name: 'note', label: f.note, width: '9.75rem' },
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
      // 1 日 1 行：追加・削除なし、コピーは翌日の行へ（日付はそのまま）
      addable: false,
      removable: false,
      copyMode: 'next',
      copyExclude: ['date'],
      maxItems: MAX_WORK_ENTRIES,
      // 日付の列があるので行番号は出さない（幅を節約）
      rowNumbers: false,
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
    shifts: wm.shifts.length ? wm.shifts.map((s) => shiftInput(s)) : [shiftInput()],
    entries: monthRows(wm),
    files: wm.files,
  }

  return (
    <Card className="pb-0">
      {/* 表の中の下拉框は余白を詰める（列幅は最長の選択肢に合わせて column-width.ts で計算） */}
      <CardContent className="[&_td_[role=combobox]]:gap-1 [&_td_[role=combobox]]:px-2">
        {/* 入力中の合計（フォームの中で計算して、表の上に表示） */}
        <div ref={setTotalsSlot} />
        <SchemaForm
          schema={workMonthFormSchema}
          fields={fields}
          columns={2}
          defaultValues={defaultValues}
          confirmLeave
          onSubmit={async (values, form) => {
            const saved = savedEntryTargets(form.getValues('entries'))
            try {
              await save.mutateAsync({ employeeId: wm.employeeId, month: wm.month, data: values })
            } catch (e) {
              // 后台のエラー（entries[k]：空行を除いた位置）を画面の行に対応させる
              if (e instanceof ApiError && e.fieldErrors)
                e.fieldErrors = Object.fromEntries(
                  Object.entries(e.fieldErrors).map(([k, v]) => [
                    k.replace(/^entries\[(\d+)](\.(\w+))?/, (m, i: string, _, field?: string) => {
                      const target = saved[Number(i)]
                      if (!target) return m
                      // 休暇の明細の区分は画面の「休暇」列
                      const name = target.leave && field === 'category' ? 'leave' : field
                      return `entries[${target.row}]${name ? `.${name}` : ''}`
                    }),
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
              onShiftTitles={setShiftTitles}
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
      const m = /^entries\.(\d+)\.(startTime|endTime|shift)$/.exec(name)
      if (!m) return
      const i = Number(m[1])
      const row = values.entries?.[i]
      if (!row) return
      if (
        row.startTime &&
        row.endTime &&
        isQuarterTime(row.startTime) &&
        isQuarterTime(row.endTime) &&
        row.endTime > row.startTime
      )
        form.setValue(
          `entries.${i}.breakMinutes`,
          String(
            breakMinutesOf(
              row.startTime,
              row.endTime,
              validBreaks(shiftOf(shiftsOf(form), row.shift)),
            ),
          ),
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
  onShiftTitles,
  onCancel,
}: {
  form: Form
  wm: WorkMonth
  standardSlot?: HTMLElement | null
  totalsSlot?: HTMLElement | null
  onShiftTitles: (titles: string[]) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const { shiftTitle } = useWorktimeLabels()
  useRowAutofill(form)
  // シフト表の名称（改行区切り：変わったときだけ親に渡す）
  const shiftTitles = useWatch({
    control: form.control,
    name: 'shifts',
    compute: (shifts) => (shifts ?? []).map((s, i) => shiftTitle(s?.name, i)).join('\n'),
  })
  useEffect(() => onShiftTitles(shiftTitles.split('\n')), [shiftTitles, onShiftTitles])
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
        name={name as 'shifts.0.start'}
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

/** エラーメッセージ（項目の下に出せない表の中の項目はまとめて表示） */
const messageOf = (errors: unknown, name: string) =>
  (get(errors, name) as { message?: string } | undefined)?.message

/**
 * シフト表：シフトごとに名称・標準作業時間（この時間外が残業）・休憩時間帯 2 枠。最大 3 行。
 * 上に平日一括入力（1 つ目のシフトで入れる）
 */
const StandardTimes = memo(function StandardTimes({ wm }: { wm: WorkMonth }) {
  const { t } = useTranslation()
  const { f, shiftTitle } = useWorktimeLabels()
  const form = useFormContext<WorkMonthFormInput>() as unknown as Form
  /** 読み上げ用の名前（班次 1・班次 2…） */
  const no = (i: number) => t('worktime.shiftLabel', { n: i + 1 })
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'shifts' })
  // memo のため、エラーは自分で購読する
  const { errors } = useFormState({ control: form.control, name: 'shifts' })
  const messages = [
    'shifts',
    'shifts.root',
    ...fields.flatMap((_, i) => [
      `shifts.${i}.name`,
      `shifts.${i}.start`,
      `shifts.${i}.end`,
      ...Array.from({ length: MAX_WORK_BREAKS }, (__, k) => [
        `shifts.${i}.breaks.${k}.start`,
        `shifts.${i}.breaks.${k}.end`,
      ]).flat(),
    ]),
  ]
    .map((n) => messageOf(errors, n))
    .filter((m): m is string => !!m)

  // シフトを削除したら、そのシフトの行は 1 つ目に、後ろのシフトの行は番号を詰める
  const removeShift = (index: number) => {
    const entries = form.getValues('entries')
    entries.forEach((e, i) => {
      const no = Number(e.shift) || 0
      if (no >= index)
        form.setValue(`entries.${i}.shift`, String(no === index ? 0 : no - 1), {
          shouldDirty: true,
        })
    })
    remove(index)
  }

  const head = 'px-2 py-1.5 text-left text-xs font-medium text-muted-foreground whitespace-nowrap'
  return (
    <div className="space-y-2 border-t pt-3" data-testid="worktime-standard">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{t('worktime.shifts')}</span>
        <Button
          type="button"
          variant="outline"
          className="ml-auto"
          title={t('worktime.fillWeekdaysHint')}
          onClick={() => fillWeekdays(wm, form)}
        >
          <CalendarPlusIcon />
          {t('worktime.fillWeekdays')}
        </Button>
      </div>
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm" data-testid="worktime-shifts-table">
          <thead className="bg-muted/50">
            <tr>
              <th className={head}>#</th>
              <th className={head}>{t('worktime.shiftName')}</th>
              <th className={head}>{f.standard}</th>
              {Array.from({ length: MAX_WORK_BREAKS }, (_, k) => (
                <th key={k} className={head}>
                  {t('worktime.breakN', { n: k + 1 })}
                </th>
              ))}
              <th className={head}>
                <span className="sr-only">{t('common.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {fields.map((field, i) => (
              <tr key={field.id} className="border-t" data-testid="worktime-shift-row">
                <td className="px-2 py-1.5 text-muted-foreground tabular-nums">{i + 1}</td>
                <td className="px-2 py-1.5">
                  <ShiftNameInput index={i} label={no(i)} placeholder={shiftTitle(null, i)} />
                </td>
                <td className="px-2 py-1.5">
                  <div className="flex items-center gap-2">
                    <TimeSelect
                      name={`shifts.${i}.start`}
                      label={`${no(i)} ${t('worktime.standardStart')}`}
                    />
                    <span className="text-muted-foreground">〜</span>
                    <TimeSelect
                      name={`shifts.${i}.end`}
                      label={`${no(i)} ${t('worktime.standardEnd')}`}
                    />
                  </div>
                </td>
                {Array.from({ length: MAX_WORK_BREAKS }, (_, k) => (
                  <td key={k} className="px-2 py-1.5">
                    <div className="flex items-center gap-2">
                      <TimeSelect
                        name={`shifts.${i}.breaks.${k}.start`}
                        label={`${no(i)} ${t('worktime.breakN', { n: k + 1 })} ${f.startTime}`}
                        clearable
                      />
                      <span className="text-muted-foreground">〜</span>
                      <TimeSelect
                        name={`shifts.${i}.breaks.${k}.end`}
                        label={`${no(i)} ${t('worktime.breakN', { n: k + 1 })} ${f.endTime}`}
                        clearable
                      />
                    </div>
                  </td>
                ))}
                <td className="px-2 py-1.5 text-right">
                  {fields.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t('worktime.removeShift', { n: i + 1 })}
                      title={t('worktime.removeShift', { n: i + 1 })}
                      onClick={() => removeShift(i)}
                    >
                      <Trash2Icon />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {fields.length < MAX_WORK_SHIFTS && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => append(shiftInput(), { shouldFocus: false })}
          >
            <PlusIcon />
            {t('worktime.addShift')}
          </Button>
        )}
        <p className="text-sm text-muted-foreground">
          {t('worktime.shiftsHint', { count: MAX_WORK_SHIFTS })}。{t('worktime.breaksHint')}
        </p>
      </div>
      {messages.length > 0 && (
        <p className="text-sm text-destructive">{[...new Set(messages)].join('・')}</p>
      )}
    </div>
  )
})

/** シフトの名称（任意、20 文字まで） */
function ShiftNameInput({
  index,
  label,
  placeholder,
}: {
  index: number
  label: string
  placeholder: string
}) {
  const { t } = useTranslation()
  const { register, formState } = useFormContext<WorkMonthFormInput>()
  const invalid = !!get(formState.errors, `shifts.${index}.name`)
  return (
    <input
      {...register(`shifts.${index}.name`)}
      aria-label={`${label} ${t('worktime.shiftName')}`}
      placeholder={placeholder}
      maxLength={20}
      className={cn(
        'h-9 w-28 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
        invalid && 'border-destructive',
      )}
    />
  )
}

/** 行の時刻（直接入力）。終日の休暇の日は入力不可 */
function RowTimeInput({
  field,
  ...props
}: {
  field: { name: string; value: unknown; onChange: (v: string) => void; onBlur: () => void }
} & Record<string, unknown>) {
  const { control } = useFormContext<WorkMonthFormInput>()
  const leave = useWatch({
    control,
    name: field.name.replace(/\.\w+$/, '.leave') as 'entries.0.leave',
  })
  return (
    <TimeInput
      {...props}
      value={String(field.value ?? '')}
      onChange={field.onChange}
      onBlur={field.onBlur}
      disabled={isFullDayLeave(leave)}
      className="px-2"
    />
  )
}

/** 行のシフト：シフト表の名称で選ぶ（シフト表の変更に追従する）。FormControl のラベル・id は props で受け取る */
/** 社内開発・提案のプロジェクト：その行の区分に合うプロジェクトだけを選択肢にする */
function ProjectSelect({
  field,
  projects,
  ...props
}: {
  field: { name: string; value: unknown; onChange: (v: string) => void; onBlur: () => void }
  projects: WorkProject[]
} & Record<string, unknown>) {
  const { control } = useFormContext<WorkMonthFormInput>()
  const category = useWatch({
    control,
    name: field.name.replace(/\.projectId$/, '.category') as 'entries.0.category',
  })
  const options = projects
    .filter((p) => p.internal === (category === 'internal'))
    // 表の幅に収めるため番号は付けない（名称だけ）
    .map((p) => ({ value: p.id, label: p.name }))
  return (
    <OptionSelect
      {...props}
      value={String(field.value ?? '')}
      onChange={(v) => field.onChange(v ?? '')}
      onBlur={field.onBlur}
      options={options}
      className="w-full"
    />
  )
}

/** 受注明細（受注作業）またはプロジェクト（プロジェクト作業・社内開発・提案）。プロジェクトのエラーはここに出す */
function WorkTargetSelect({
  field,
  lineOptions,
  projects,
  ...props
}: {
  field: { name: string; value: unknown; onChange: (v: string) => void; onBlur: () => void }
  lineOptions: { value: string; label: string }[]
  projects: WorkProject[]
} & Record<string, unknown>) {
  const { control } = useFormContext<WorkMonthFormInput>()
  const row = field.name.replace(/\.orderLineId$/, '')
  const category = useWatch({ control, name: `${row}.category` as 'entries.0.category' })
  const project = useController({ control, name: `${row}.projectId` as 'entries.0.projectId' })
  if (category === 'order')
    return (
      <OptionSelect
        {...props}
        value={String(field.value ?? '')}
        onChange={(v) => field.onChange(v ?? '')}
        onBlur={field.onBlur}
        options={lineOptions}
        className="w-full"
      />
    )
  const error = project.fieldState.error?.message
  return (
    <div className="grid gap-1.5">
      <ProjectSelect
        {...props}
        field={project.field as never}
        projects={projects}
        aria-invalid={!!error || undefined}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

function ShiftSelect({
  field,
  shiftTitle,
  ...props
}: {
  field: { name: string; value: unknown; onChange: (v: string) => void; onBlur: () => void }
  shiftTitle: (name: string | null | undefined, index: number) => string
} & Record<string, unknown>) {
  const { control } = useFormContext<WorkMonthFormInput>()
  const shifts = useWatch({ control, name: 'shifts' }) ?? []
  const leave = useWatch({
    control,
    name: field.name.replace(/\.shift$/, '.leave') as 'entries.0.leave',
  })
  const options = shifts.map((s, i) => ({ value: String(i), label: shiftTitle(s?.name, i) }))
  return (
    <OptionSelect
      {...props}
      value={String(field.value ?? '0')}
      onChange={(v) => field.onChange(v ?? '0')}
      onBlur={field.onBlur}
      options={options}
      disabled={shifts.length < 2 || isFullDayLeave(leave)}
      className="w-full px-2"
    />
  )
}

/** 未入力の平日（空行だけの日、休日を除く）を標準作業時間の作業にする。空行を削除してしまった平日も補う */
function fillWeekdays(wm: WorkMonth, form: Form) {
  const ctx = contextOf(wm, form)
  const workday = (d: string) => !isHoliday(d, ctx.holidays)
  const current = form.getValues('entries')
  const filled = new Set(current.filter((e) => !isBlankEntry(e)).map((e) => e.date))
  const next = current.map((e) =>
    isBlankEntry(e) && workday(e.date) && !filled.has(e.date) ? standardEntry(e.date, ctx) : e,
  )
  const present = new Set(next.map((e) => e.date))
  const added = daysOf(wm.month)
    .filter((d) => workday(d) && !present.has(d))
    .map((d) => standardEntry(d, ctx))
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
        changed.startsWith('shifts')
      )
        setTick((n) => n + 1)
    })
    return unsubscribe
  }, [form, row])
  const entry = form.getValues(row as 'entries.0') as WorkEntryInput | undefined
  const times = rowTimes(entry, (form.getValues('shifts') ?? []) as RowShift[], holidays)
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
const LiveTotals = memo(function LiveTotals({ wm }: { wm: WorkMonth }) {
  const { t } = useTranslation()
  const form = useFormContext<WorkMonthFormInput>()
  // どの項目の変更（休憩の自動計算・一括入力・AI 読み取りを含む）でも再計算する
  const [, setTick] = useState(0)
  useEffect(() => {
    const { unsubscribe } = form.watch(() => setTick((n) => n + 1))
    return unsubscribe
  }, [form])
  const { entries, shifts } = form.getValues()
  const holidays = rowContext(wm).holidays
  const totals = liveTotals(entries ?? [], (shifts ?? []) as RowShift[], holidays)
  return (
    <StatTiles
      className="mb-4"
      testId="worktime-live-totals"
      live
      items={[
        {
          label: t('worktime.liveWorkDays'),
          value: t('worktime.daysUnit', { count: totals.workDays }),
        },
        {
          label: t('worktime.liveHolidayDays'),
          value: t('worktime.daysUnit', { count: totals.holidayDays }),
        },
        {
          label: t('worktime.workHours'),
          value: t('worktime.hoursUnit', { hours: hoursOf(totals.work) }),
        },
        {
          label: t('worktime.fields.overtimeHours'),
          value: t('worktime.hoursUnit', { hours: hoursOf(totals.overtime) }),
        },
      ]}
    />
  )
})
