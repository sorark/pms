import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { FieldValues } from 'react-hook-form'
import { useMoneySettings, type FileInfo } from '@sorark/raku/core'
import {
  FileUpload,
  mapToOptions,
  SchemaForm,
  type FieldConfig,
  type ListItemField,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { projectRemoteOptions } from '@/services/projects'
import { salesOrderRemoteOptions } from '@/services/purchase-orders'
import {
  MAX_TRAVEL_LINES,
  travelFormSchemaFor,
  type TravelFormInput,
  type TravelFormValues,
} from '@/types/travel-expense'
import { newTravelLine } from './travel-form-values'
import { useExpenseLabels } from './use-expense-labels'
import { LIST_AMOUNT_WIDTH } from '@/components/form-widths'

function useFormFields(editing: boolean, month: string): FieldConfig<TravelFormInput>[] {
  const { t } = useTranslation()
  const money = useMoneySettings()
  const { f, tl, typeMap, modeMap } = useExpenseLabels()
  const currency = money.defaultCurrency ?? 'JPY'
  const basic = t('expense.sections.basic')
  const lines = t('expense.sections.lines')
  const other = t('expense.sections.other')
  const transport = (row: FieldValues) => row.type === 'transport'
  const lineFields: ListItemField[] = [
    { name: 'lineDate', label: tl.lineDate, type: 'date', width: '10rem' },
    {
      name: 'type',
      label: tl.type,
      type: 'select',
      options: mapToOptions(typeMap),
      width: '10rem',
    },
    {
      name: 'transport',
      label: tl.transport,
      type: 'select',
      options: mapToOptions(modeMap),
      width: '8rem',
      disabled: (row) => !transport(row),
      disabledValue: '',
    },
    {
      name: 'fromPlace',
      label: tl.fromPlace,
      width: '8rem',
      placeholder: '新宿',
      disabled: (row) => !transport(row),
      disabledValue: '',
    },
    {
      name: 'toPlace',
      label: tl.toPlace,
      width: '8rem',
      placeholder: '横浜',
      disabled: (row) => !transport(row),
      disabledValue: '',
    },
    {
      name: 'roundTrip',
      label: tl.roundTrip,
      type: 'checkbox',
      width: '4rem',
      disabled: (row) => !transport(row),
      disabledValue: false,
    },
    {
      name: 'amount',
      label: tl.amount,
      type: 'amount',
      currency,
      width: LIST_AMOUNT_WIDTH,
    },
    { name: 'purpose', label: tl.purpose, span: 2, placeholder: '客先訪問（定例会）' },
    {
      name: 'orderId',
      label: tl.order,
      type: 'combobox',
      emptyLabel: '-',
      remote: salesOrderRemoteOptions,
      span: 2,
      group: 'more',
      description: t('expense.hints.order'),
    },
    {
      name: 'projectId',
      label: tl.project,
      type: 'combobox',
      emptyLabel: '-',
      remote: projectRemoteOptions,
      span: 2,
      group: 'more',
      disabled: (row) => !!row.orderId,
      disabledValue: '',
      description: t('expense.hints.project'),
    },
    { name: 'note', label: tl.note, span: 2, group: 'more' },
  ]
  // 対象月：今月の前後（新規だけ選べる）
  const now = currentMonth()
  const months = Array.from({ length: 7 }, (_, i) => shiftMonth(now, 1 - i))
  if (!months.includes(month)) months.push(month)
  return [
    {
      section: basic,
      name: 'month',
      label: t('travel.fields.month'),
      type: 'select',
      options: months.map((m) => ({ value: m, label: m })),
      disabled: editing,
      description: t('travel.hints.month'),
    },
    {
      section: lines,
      name: 'lines',
      label: f.lines,
      type: 'list',
      description: t('travel.hints.amount'),
      // 受注・プロジェクト・備考は行の下の附属行（常に表示）
      itemGroups: [{ name: 'more' }],
      itemFields: lineFields,
      newItem: newTravelLine,
      minItems: 1,
      maxItems: MAX_TRAVEL_LINES,
      addText: t('travel.line.add'),
    },
    {
      section: other,
      name: 'files',
      label: f.files,
      render: (field) => (
        <FileUpload
          value={field.value as FileInfo[]}
          onChange={field.onChange}
          maxCount={20}
          multiple
        />
      ),
    },
    { section: other, name: 'note', label: f.note, type: 'textarea', span: 2 },
  ]
}

/** 旅費交通費精算の新建 / 编辑表单（独立页面中使用）。金額・合計は后台で計算 */
export function TravelForm({
  defaultValues,
  editing,
  onSubmit,
  onCancel,
}: {
  defaultValues: TravelFormInput
  editing: boolean
  onSubmit: (values: TravelFormValues) => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const money = useMoneySettings()
  const fields = useFormFields(editing, defaultValues.month)
  const schema = useMemo(
    () => travelFormSchemaFor(money.defaultCurrency ?? 'JPY'),
    [money.defaultCurrency],
  )
  return (
    <Card className="max-w-7xl pb-0">
      <CardContent className="space-y-4">
        <SchemaForm
          schema={schema}
          columns={2}
          className="space-y-6"
          fields={fields}
          defaultValues={defaultValues}
          onSubmit={onSubmit}
          confirmLeave
          footer={(form) => (
            <div className="sticky bottom-0 z-10 -mx-6 grid grid-cols-2 gap-2 rounded-b-xl border-t bg-card px-6 py-3 sm:flex sm:justify-end">
              <Button type="button" variant="outline" onClick={onCancel}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {t('common.save')}
              </Button>
            </div>
          )}
        />
      </CardContent>
    </Card>
  )
}
