import { CalendarPlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'
import { ApiError, cn, uploadFile, type FileInfo } from '@sorark/raku/core'
import {
  FileUpload,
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
  isBlankEntry,
  MAX_WORK_ENTRIES,
  MAX_WORK_FILES,
  savedEntryIndexes,
  TIME_OPTIONS,
  workMonthFormSchema,
  type WorkAssignment,
  type WorkEntryInput,
  type WorkMonth,
  type WorkMonthFormInput,
} from '@/types/worktime'
import { isWeekend, useWorktimeLabels } from './use-worktime-labels'
import { blankEntry, byDate, daysOf, mergeReadRows, monthRows } from './work-month-rows'

const timeOptions = TIME_OPTIONS.map((v) => ({ value: v, label: v }))
const breakOptions = BREAK_OPTIONS.map((v) => ({ value: String(v), label: String(v) }))

/** 標準の作業（平日一括入力）：9:00〜18:00・休憩 60 分 */
const standardEntry = (date: string, assignments: WorkAssignment[]): WorkEntryInput => ({
  ...blankEntry(date, assignments),
  startTime: '09:00',
  endTime: '18:00',
})

/** 明細の入力（その月の毎日を並べた表、空行は保存しない）。時刻・休憩は 15 分単位の選択肢 */
export function WorkMonthForm({ wm, onDone }: { wm: WorkMonth; onDone: () => void }) {
  const { t } = useTranslation()
  const { f, categoryOptions, dateLabel } = useWorktimeLabels()
  const { save } = useWorkMonthActions()
  const assignments = wm.assignments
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
      render: (field) => (
        <span
          className={cn(
            'inline-flex h-9 items-center text-sm whitespace-nowrap tabular-nums',
            isWeekend(String(field.value)) && 'text-destructive',
          )}
        >
          {dateLabel(String(field.value))}
        </span>
      ),
    },
    {
      name: 'category',
      label: f.category,
      type: 'select',
      options: categoryOptions,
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
      width: '7.5rem',
    },
    {
      name: 'endTime',
      label: f.endTime,
      type: 'select',
      options: timeOptions,
      emptyLabel: '—',
      width: '7.5rem',
    },
    {
      name: 'breakMinutes',
      label: f.breakMinutes,
      type: 'select',
      options: breakOptions,
      width: '6.5rem',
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
        options: categoryOptions,
      },
      { name: 'note', label: f.note, kind: 'text' },
    ],
    apply: async (read, { form, file }) => {
      const current = form.getValues('entries') as WorkEntryInput[]
      const { rows, count } = mergeReadRows(current, read, wm.month, assignments)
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
      description: t('worktime.rowsHint'),
      aiRows,
    },
    {
      name: 'files',
      label: t('worktime.files'),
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
    entries: monthRows(wm),
    files: wm.files,
  }

  return (
    <Card className="pb-0">
      <CardContent>
        <SchemaForm
          schema={workMonthFormSchema}
          fields={fields}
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
          footer={(form) => <Footer form={form} wm={wm} onCancel={onDone} />}
        />
      </CardContent>
    </Card>
  )
}

function Footer({
  form,
  wm,
  onCancel,
}: {
  form: UseFormReturn<WorkMonthFormInput, unknown, unknown>
  wm: WorkMonth
  onCancel: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="sticky bottom-0 z-10 -mx-6 flex flex-wrap items-center gap-2 rounded-b-xl border-t bg-card px-6 py-3">
      <Button
        type="button"
        variant="outline"
        title={t('worktime.fillWeekdaysHint')}
        onClick={() => {
          // 未入力の平日（空行だけの日）を標準の作業にする。空行を削除してしまった平日も補う
          const current = form.getValues('entries')
          const filled = new Set(current.filter((e) => !isBlankEntry(e)).map((e) => e.date))
          const next = current.map((e) =>
            isBlankEntry(e) && !isWeekend(e.date) && !filled.has(e.date)
              ? standardEntry(e.date, wm.assignments)
              : e,
          )
          const present = new Set(next.map((e) => e.date))
          const added = daysOf(wm.month)
            .filter((d) => !isWeekend(d) && !present.has(d))
            .map((d) => standardEntry(d, wm.assignments))
          form.setValue('entries', [...next, ...added].sort(byDate).slice(0, MAX_WORK_ENTRIES), {
            shouldDirty: true,
          })
        }}
      >
        <CalendarPlusIcon />
        {t('worktime.fillWeekdays')}
      </Button>
      <div className="ml-auto flex gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {t('common.save')}
        </Button>
      </div>
    </div>
  )
}
