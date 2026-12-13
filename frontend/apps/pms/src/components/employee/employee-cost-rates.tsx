import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { currencyOptions, useMoneySettings } from '@sorark/raku/core'
import {
  Amount,
  ConfirmButton,
  DataTable,
  ModalForm,
  SectionTitle,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Badge } from '@sorark/raku/ui/badge'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { useCostRates, useCostRateWrites } from '@/services/cost-rates'
import { costRateFormSchema, type CostRate } from '@/types/cost-rate'
import type { Employee } from '@/types/employee'

/** 適用開始月の選択肢：2 年前〜1 年後（新しい順） */
function startMonthOptions(selected?: string) {
  const now = currentMonth()
  const months = Array.from({ length: 37 }, (_, i) => shiftMonth(now, 12 - i))
  if (selected && !months.includes(selected)) months.push(selected)
  return months.map((m) => ({ value: m, label: m }))
}

/**
 * 社員の原価単価（時間単価）の履歴。参照・編集とも employee:cost、正社員・契約社員だけ（呼び出し側で判定）。
 * プロジェクトの労務費 = 承認済みの作業時間 × その月の単価
 */
export function EmployeeCostRates({ employee }: { employee: Employee }) {
  const { t, i18n } = useTranslation()
  const money = useMoneySettings()
  const { data: rates = [], isFetching } = useCostRates(employee.id)
  const { create, update, remove } = useCostRateWrites(employee.id)
  /** null = 关闭；'new' = 新建 */
  const [editing, setEditing] = useState<CostRate | 'new' | null>(null)
  const current = editing && editing !== 'new' ? editing : undefined
  const f = (key: 'startMonth' | 'period' | 'hourlyRate' | 'note') => t(`costRate.fields.${key}`)

  const columns: DataTableColumnDef<CostRate>[] = [
    {
      id: 'period',
      header: f('period'),
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <span className="flex items-center gap-2 tabular-nums">
          {row.original.startMonth} 〜 {row.original.endMonth ?? ''}
          {row.index === 0 && <Badge variant="secondary">{t('costRate.current')}</Badge>}
        </span>
      ),
    },
    {
      id: 'hourlyRate',
      header: f('hourlyRate'),
      meta: { align: 'right' },
      cell: ({ row }) => (
        <Amount value={row.original.hourlyRate} currency={row.original.currency} />
      ),
    },
    { accessorKey: 'note', header: f('note'), cell: ({ row }) => row.original.note ?? '' },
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
      meta: { width: 100, mobile: 'actions' },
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
            title={t('costRate.deleteConfirm', { month: row.original.startMonth })}
            onConfirm={() => remove.mutateAsync(row.original)}
          >
            <Trash2Icon className="text-destructive" />
          </ConfirmButton>
        </div>
      ),
    },
  ]

  return (
    <Card className="gap-4" data-testid="employee-cost-rates">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {t('costRate.title')}
          </SectionTitle>
          <CardDescription>{t('costRate.description')}</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
          <PlusIcon />
          {t('costRate.create')}
        </Button>
      </CardHeader>
      <CardContent>
        {rates.length === 0 && !isFetching ? (
          <p className="text-sm text-muted-foreground">{t('costRate.empty')}</p>
        ) : (
          <DataTable
            columns={columns}
            data={rates}
            loading={isFetching}
            paginate={false}
            columnToggle={false}
          />
        )}
      </CardContent>
      <ModalForm
        title={current ? t('costRate.edit') : t('costRate.create')}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        schema={costRateFormSchema}
        fields={[
          {
            name: 'startMonth',
            label: f('startMonth'),
            type: 'select',
            options: startMonthOptions(current?.startMonth),
          },
          {
            name: 'currency',
            label: t('order.fields.currency'),
            type: 'select',
            options: currencyOptions(money.currencies, i18n.language),
            hidden: () => !money.multiple,
          },
          {
            name: 'hourlyRate',
            label: f('hourlyRate'),
            type: 'amount',
            currency: (v) => v.currency ?? money.defaultCurrency,
          },
          { name: 'note', label: f('note') },
        ]}
        defaultValues={
          current
            ? {
                startMonth: current.startMonth,
                hourlyRate: current.hourlyRate,
                currency: current.currency,
                note: current.note ?? '',
                version: current.version,
              }
            : { startMonth: currentMonth(), hourlyRate: '', note: '' }
        }
        onSubmit={(values) =>
          current
            ? update.mutateAsync({ id: current.id, data: values })
            : create.mutateAsync(values)
        }
      />
    </Card>
  )
}
