import { createFileRoute } from '@tanstack/react-router'
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import {
  Amount,
  ConfirmButton,
  DataTable,
  ModalForm,
  PageContainer,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Badge } from '@sorark/raku/ui/badge'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { useTravelRules, useTravelRuleWrites } from '@/services/expenses'
import { travelRuleFormSchema, type TravelRule } from '@/types/travel-expense'

/** 旅費規程（経理）：日当・宿泊費の上限を適用開始月ごとに */
export const Route = createFileRoute('/_layout/travel-rules')({
  beforeLoad: requirePermission('expense:pay'),
  component: TravelRulesPage,
})

type RuleField = 'startMonth' | 'period' | 'perDiemDay' | 'perDiemStay' | 'lodgingLimit' | 'note'

function TravelRulesPage() {
  const { t } = useTranslation()
  const { data: rules = [], isFetching } = useTravelRules()
  const { create, update, remove } = useTravelRuleWrites()
  const [editing, setEditing] = useState<TravelRule | 'new' | null>(null)
  const current = editing && editing !== 'new' ? editing : undefined
  const base = current ?? (editing === 'new' ? rules[0] : undefined)
  const f = (k: RuleField) => t(`travel.rules.fields.${k}`)
  const amount = (k: 'perDiemDay' | 'perDiemStay' | 'lodgingLimit') =>
    ({
      id: k,
      header: f(k),
      meta: { align: 'right' },
      cell: ({ row }) =>
        row.original[k] ? (
          <Amount value={row.original[k]} currency={row.original.currency} />
        ) : (
          <span className="text-muted-foreground">{t('travel.rules.unset')}</span>
        ),
    }) satisfies DataTableColumnDef<TravelRule>
  const columns: DataTableColumnDef<TravelRule>[] = [
    {
      id: 'period',
      header: f('period'),
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <span className="flex items-center gap-2 tabular-nums">
          {row.original.startMonth} 〜 {row.original.endMonth ?? ''}
          {row.index === 0 && <Badge variant="secondary">{t('salary.current')}</Badge>}
        </span>
      ),
    },
    amount('perDiemDay'),
    amount('perDiemStay'),
    amount('lodgingLimit'),
    {
      id: 'note',
      header: f('note'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) => row.original.note ?? '',
    },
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
            title={t('travel.rules.deleteConfirm', { month: row.original.startMonth })}
            onConfirm={() => remove.mutateAsync(row.original)}
          >
            <Trash2Icon className="text-destructive" />
          </ConfirmButton>
        </div>
      ),
    },
  ]
  const now = currentMonth()
  const months = Array.from({ length: 37 }, (_, i) => shiftMonth(now, 12 - i))
  if (current && !months.includes(current.startMonth)) months.push(current.startMonth)
  const currency = base?.currency ?? 'JPY'

  return (
    <PageContainer
      title={t('travel.rules.title')}
      description={t('travel.rules.description')}
      extra={
        <Button onClick={() => setEditing('new')}>
          <PlusIcon />
          {t('travel.rules.create')}
        </Button>
      }
    >
      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={rules}
            loading={isFetching}
            paginate={false}
            columnToggle={false}
          />
        </CardContent>
      </Card>
      <ModalForm
        title={current ? t('travel.rules.edit') : t('travel.rules.create')}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        schema={travelRuleFormSchema}
        columns={2}
        fields={[
          {
            name: 'startMonth',
            label: f('startMonth'),
            type: 'select',
            options: months.map((m) => ({ value: m, label: m })),
          },
          {
            name: 'lodgingLimit',
            label: f('lodgingLimit'),
            type: 'amount',
            currency,
            description: t('travel.rules.hints.lodgingLimit'),
          },
          {
            name: 'perDiemDay',
            label: f('perDiemDay'),
            type: 'amount',
            currency,
            description: t('travel.rules.hints.perDiem'),
          },
          {
            name: 'perDiemStay',
            label: f('perDiemStay'),
            type: 'amount',
            currency,
            description: t('travel.rules.hints.perDiem'),
          },
          { name: 'note', label: f('note'), span: 2 },
        ]}
        defaultValues={{
          startMonth: current ? current.startMonth : now,
          perDiemDay: base?.perDiemDay ?? '',
          perDiemStay: base?.perDiemStay ?? '',
          lodgingLimit: base?.lodgingLimit ?? '',
          note: current ? (current.note ?? '') : '',
          version: current?.version,
        }}
        onSubmit={(values) =>
          current
            ? update.mutateAsync({ id: current.id, data: values })
            : create.mutateAsync(values)
        }
      />
    </PageContainer>
  )
}
