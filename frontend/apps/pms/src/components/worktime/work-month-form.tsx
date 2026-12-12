import { CalendarPlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { SchemaForm, type FieldConfig, type ListItemField } from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { useWorkMonthActions } from '@/services/worktime'
import {
  BREAK_OPTIONS,
  hhmm,
  MAX_WORK_ENTRIES,
  TIME_OPTIONS,
  workMonthFormSchema,
  type WorkAssignment,
  type WorkEntryInput,
  type WorkMonth,
  type WorkMonthFormInput,
} from '@/types/worktime'
import { isWeekend, useWorktimeLabels } from './use-worktime-labels'

const timeOptions = TIME_OPTIONS.map((v) => ({ value: v, label: v }))
const breakOptions = BREAK_OPTIONS.map((v) => ({ value: String(v), label: String(v) }))

/** 標準の作業（平日一括入力・行の追加の初期値）：最初の担当受注明細、9:00〜18:00・休憩 60 分 */
const standardEntry = (date: string, assignments: WorkAssignment[]): WorkEntryInput => ({
  date,
  category: assignments.length ? 'order' : 'internal',
  orderLineId: assignments[0]?.orderLineId ?? '',
  startTime: '09:00',
  endTime: '18:00',
  breakMinutes: '60',
  note: '',
})

/** その月の日付（yyyy-MM-dd）一覧 */
const daysOf = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
}

/** 明細の入力（その月の明細を丸ごと保存）。時刻・休憩は 15 分単位の選択肢 */
export function WorkMonthForm({ wm, onDone }: { wm: WorkMonth; onDone: () => void }) {
  const { t } = useTranslation()
  const { f, categoryOptions } = useWorktimeLabels()
  const { save } = useWorkMonthActions()
  const assignments = wm.assignments
  const lineOptions = assignments.map((a) => ({
    value: a.orderLineId,
    label: `${a.orderNumber} ${a.item}（${a.partnerName}）`,
  }))
  const days = daysOf(wm.month)

  const itemFields: ListItemField<WorkEntryInput>[] = [
    { name: 'date', label: f.date, type: 'date', width: '10rem' },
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
    { name: 'startTime', label: f.startTime, type: 'select', options: timeOptions, width: '6rem' },
    { name: 'endTime', label: f.endTime, type: 'select', options: timeOptions, width: '6rem' },
    {
      name: 'breakMinutes',
      label: f.breakMinutes,
      type: 'select',
      options: breakOptions,
      width: '6rem',
    },
    { name: 'note', label: f.note },
  ]
  const fields: FieldConfig<WorkMonthFormInput>[] = [
    {
      name: 'entries',
      label: t('worktime.title'),
      type: 'list',
      itemFields: itemFields as ListItemField[],
      newItem: () => standardEntry(days.find((d) => !isWeekend(d)) ?? days[0], assignments),
      maxItems: MAX_WORK_ENTRIES,
      addText: t('worktime.addRow'),
    },
  ]
  const defaultValues: WorkMonthFormInput = {
    version: wm.id ? wm.version : null,
    entries: wm.entries.map((e) => ({
      date: e.date,
      category: e.category,
      orderLineId: e.orderLineId ?? '',
      startTime: hhmm(e.startTime),
      endTime: hhmm(e.endTime),
      breakMinutes: String(e.breakMinutes),
      note: e.note ?? '',
    })),
  }

  return (
    <Card className="pb-0">
      <CardContent>
        <SchemaForm
          schema={workMonthFormSchema}
          fields={fields}
          defaultValues={defaultValues}
          confirmLeave
          onSubmit={async (values) => {
            await save.mutateAsync({ employeeId: wm.employeeId, month: wm.month, data: values })
            toast.success(t('worktime.saved'))
            onDone()
          }}
          footer={(form) => (
            <div className="sticky bottom-0 z-10 -mx-6 flex flex-wrap items-center gap-2 rounded-b-xl border-t bg-card px-6 py-3">
              <Button
                type="button"
                variant="outline"
                title={t('worktime.fillWeekdaysHint')}
                onClick={() => {
                  // 未入力の平日に標準の作業を追加し、日付順に並べる
                  const current = form.getValues('entries')
                  const filled = new Set(current.map((e) => e.date))
                  const added = days
                    .filter((d) => !isWeekend(d) && !filled.has(d))
                    .map((d) => standardEntry(d, assignments))
                  const next = [...current, ...added]
                    .sort((a, b) =>
                      `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`),
                    )
                    .slice(0, MAX_WORK_ENTRIES)
                  form.setValue('entries', next, { shouldDirty: true })
                }}
              >
                <CalendarPlusIcon />
                {t('worktime.fillWeekdays')}
              </Button>
              <div className="ml-auto flex gap-2">
                <Button type="button" variant="outline" onClick={onDone}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {t('common.save')}
                </Button>
              </div>
            </div>
          )}
        />
      </CardContent>
    </Card>
  )
}
