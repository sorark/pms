import { createFileRoute } from '@tanstack/react-router'
import {
  CalendarSyncIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requireAuth } from '@sorark/raku/core'
import {
  Access,
  ConfirmButton,
  DataTable,
  ModalForm,
  PageContainer,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { HolidayImportDialog } from '@/components/calendar/holiday-import-dialog'
import { useWorktimeLabels } from '@/components/worktime/use-worktime-labels'
import { useHolidayWrites, useHolidays } from '@/services/calendar'
import { holidayFormSchema, type Holiday } from '@/types/calendar'

const searchSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional().catch(undefined),
})

/** 会社カレンダー：登录即可查看，休日の登録・変更は calendar:edit */
export const Route = createFileRoute('/_layout/calendar')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requireAuth,
  component: CalendarPage,
})

function CalendarPage() {
  const { t } = useTranslation()
  const { year = new Date().getFullYear() } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: holidays = [], isFetching } = useHolidays(year)
  const { create, update, remove } = useHolidayWrites()
  const { dateLabel } = useWorktimeLabels()
  /** null = 关闭；'new' = 新建 */
  const [editing, setEditing] = useState<Holiday | 'new' | null>(null)
  const [importing, setImporting] = useState(false)
  const current = editing && editing !== 'new' ? editing : undefined
  const f = (key: 'date' | 'name') => t(`calendar.fields.${key}`)

  const columns: DataTableColumnDef<Holiday>[] = [
    {
      id: 'date',
      header: f('date'),
      meta: { width: 160 },
      cell: ({ row }) => (
        <span className="tabular-nums">
          {row.original.date.slice(0, 4)}/{dateLabel(row.original.date)}
        </span>
      ),
    },
    { accessorKey: 'name', header: f('name'), meta: { mobile: 'title' } },
    {
      id: 'updatedAt',
      header: t('common.lastUpdated'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) => (
        <UpdatedInfo at={row.original.updatedAt} by={row.original.updatedByName} />
      ),
    },
    {
      id: 'actions',
      header: t('common.actions'),
      meta: { width: 100, mobile: 'actions', permission: 'calendar:edit' },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('common.edit')}
            onClick={() => setEditing(row.original)}
          >
            <PencilIcon />
          </Button>
          <ConfirmButton
            variant="ghost"
            size="icon-sm"
            aria-label={t('common.delete')}
            danger
            title={t('calendar.deleteConfirm', { name: row.original.name })}
            onConfirm={() => remove.mutateAsync(row.original)}
          >
            <Trash2Icon className="text-destructive" />
          </ConfirmButton>
        </div>
      ),
    },
  ]

  const nav = (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        aria-label={t('calendar.prevYear')}
        onClick={() => navigate({ search: { year: year - 1 }, replace: true })}
      >
        <ChevronLeftIcon />
      </Button>
      <span className="min-w-14 text-center font-semibold tabular-nums" data-testid="calendar-year">
        {year}
      </span>
      <Button
        variant="outline"
        size="icon"
        aria-label={t('calendar.nextYear')}
        onClick={() => navigate({ search: { year: year + 1 }, replace: true })}
      >
        <ChevronRightIcon />
      </Button>
    </div>
  )

  return (
    <PageContainer
      title={t('calendar.title')}
      description={t('calendar.description')}
      extra={
        <Access permission="calendar:edit">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setImporting(true)}>
              <CalendarSyncIcon />
              {t('calendar.import')}
            </Button>
            <Button onClick={() => setEditing('new')}>
              <PlusIcon />
              {t('calendar.create')}
            </Button>
          </div>
        </Access>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        {nav}
        <span className="text-sm text-muted-foreground">{t('calendar.weekendNote')}</span>
      </div>
      <DataTable
        columns={columns}
        data={holidays}
        loading={isFetching}
        paginate={false}
        maxHeight="70vh"
        columnToggle={false}
      />

      <HolidayImportDialog open={importing} onOpenChange={setImporting} />

      <ModalForm
        title={current ? t('calendar.edit') : t('calendar.create')}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        schema={holidayFormSchema}
        fields={[
          { name: 'date', label: f('date'), type: 'date' },
          { name: 'name', label: f('name') },
        ]}
        defaultValues={
          current
            ? { date: current.date, name: current.name, version: current.version }
            : { date: '', name: '' }
        }
        onSubmit={(values) =>
          current
            ? update.mutateAsync({ id: current.id, data: values })
            : create.mutateAsync(values)
        }
      />
    </PageContainer>
  )
}
