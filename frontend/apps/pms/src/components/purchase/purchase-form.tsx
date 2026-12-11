import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useWatch, type Control, type FieldValues } from 'react-hook-form'
import { currencyOptions, useMoneySettings, type FileInfo } from '@sorark/raku/core'
import { useLocale } from '@sorark/raku/i18n'
import {
  FileUpload,
  mapToOptions,
  SchemaForm,
  type FieldConfig,
  type ListItemField,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { useOrderLabels } from '@/components/order/use-order-labels'
import { employeeRemoteOptions } from '@/services/employees'
import { orderHooks } from '@/services/orders'
import { useDepts } from '@/services/organization'
import { supplierRemoteOptions } from '@/services/partners'
import { salesOrderRemoteOptions } from '@/services/purchase-orders'
import { deptOptions } from '@/types/dept'
import { MAX_LINES, type Order } from '@/types/order'
import {
  purchaseFormSchema,
  type PurchaseFormInput,
  type PurchaseFormValues,
  type PurchaseLineInput,
} from '@/types/purchase'
import { newPurchaseLine } from './form-values'
import { usePurchaseLabels } from './use-purchase-labels'

const row = (r: FieldValues) => r as PurchaseLineInput
const notMonth = (r: FieldValues) => row(r).unit !== 'month'
const notRange = (r: FieldValues) => notMonth(r) || row(r).settlement !== 'range'

/** 受注明細の選択肢：「1. SE（開発支援）」 */
const salesLineOptions = (order?: Order) =>
  (order?.lines ?? []).map((l, i) => ({
    value: l.id,
    label: `${i + 1}. ${l.item}${l.employee ? `（${l.employee.name}）` : ''}`,
  }))

function useLineFields(
  currency: (values: FieldValues) => string | undefined,
  salesOrder?: Order,
): ListItemField[] {
  const { t } = useTranslation()
  const { lf, unitOptions, settlementOptions } = useOrderLabels()
  const amount = (name: string, label: string) =>
    ({
      name,
      label,
      type: 'amount',
      currency: (_r: FieldValues, values: FieldValues) => currency(values),
    }) satisfies ListItemField
  const settlement = { group: 'settlement', hidden: notRange } as const
  return [
    { name: 'item', label: lf.item, span: 2, placeholder: 'PG（開発支援）' },
    {
      name: 'employeeId',
      label: lf.employee,
      type: 'combobox',
      emptyLabel: '-',
      remote: employeeRemoteOptions,
      span: 2,
      width: '13rem',
    },
    { name: 'unit', label: lf.unit, type: 'select', options: unitOptions, width: '6rem' },
    { ...amount('unitPrice', lf.unitPrice), width: '9rem' },
    { name: 'quantity', label: lf.quantity, placeholder: '1', width: '5.5rem' },
    {
      name: 'settlement',
      label: lf.settlement,
      type: 'select',
      options: settlementOptions,
      disabled: notMonth,
      disabledValue: 'none',
      width: '7.5rem',
    },
    { name: 'lowerHours', label: lf.lowerHours, placeholder: '140', width: '8rem', ...settlement },
    { name: 'upperHours', label: lf.upperHours, placeholder: '180', width: '8rem', ...settlement },
    { ...amount('excessRate', lf.excessRate), width: '10rem', ...settlement },
    { ...amount('deductionRate', lf.deductionRate), width: '10rem', ...settlement },
    {
      name: 'salesLineId',
      label: t('purchase.line.salesLine'),
      type: 'select',
      emptyLabel: '-',
      options: salesLineOptions(salesOrder),
      description: t('purchase.hints.salesLine'),
      span: 2,
      group: 'more',
    },
    {
      name: 'startDate',
      label: lf.startDate,
      type: 'date',
      description: t('purchase.hints.lineDates'),
      width: '10rem',
      group: 'more',
    },
    { name: 'endDate', label: lf.endDate, type: 'date', width: '10rem', group: 'more' },
    { name: 'note', label: lf.note, span: 2, group: 'more' },
  ]
}

function useFormFields(salesOrder?: Order): FieldConfig<PurchaseFormInput>[] {
  const { t } = useTranslation()
  const { lang } = useLocale()
  const money = useMoneySettings()
  const { data: depts = [] } = useDepts()
  const { typeMap } = useOrderLabels()
  const { f, statusMap } = usePurchaseLabels()
  const currency = (v: FieldValues) => (v.currency as string) || money.defaultCurrency
  const lineFields = useLineFields(currency, salesOrder)
  const basic = t('order.sections.basic')
  const period = t('order.sections.period')
  const lines = t('order.sections.lines')
  const other = t('order.sections.other')
  return [
    {
      section: basic,
      name: 'partnerId',
      label: f.partner,
      type: 'combobox',
      remote: supplierRemoteOptions,
    },
    {
      section: basic,
      name: 'title',
      label: f.title,
      placeholder: '基幹システム開発支援（PG 要員）',
    },
    {
      section: basic,
      name: 'salesOrderId',
      label: f.salesOrder,
      type: 'combobox',
      emptyLabel: '-',
      remote: salesOrderRemoteOptions,
      description: t('purchase.hints.salesOrder'),
    },
    {
      section: basic,
      name: 'contractType',
      label: f.contractType,
      type: 'select',
      options: mapToOptions(typeMap),
    },
    {
      section: basic,
      name: 'status',
      label: f.status,
      type: 'select',
      options: mapToOptions(statusMap),
    },
    { section: basic, name: 'orderDate', label: f.orderDate, type: 'date' },
    { section: period, name: 'startDate', label: f.startDate, type: 'date' },
    { section: period, name: 'endDate', label: f.endDate, type: 'date' },
    {
      section: period,
      name: 'deptId',
      label: f.dept,
      type: 'combobox',
      options: deptOptions(depts),
    },
    {
      section: period,
      name: 'ownerId',
      label: f.owner,
      type: 'combobox',
      remote: employeeRemoteOptions,
    },
    {
      section: period,
      name: 'currency',
      label: f.currency,
      type: 'select',
      options: currencyOptions(money.currencies, lang),
      hidden: () => !money.multiple,
    },
    {
      section: lines,
      name: 'lines',
      label: f.lines,
      type: 'list',
      itemGroups: [
        { name: 'settlement', label: t('order.line.settlementTerms') },
        { name: 'more', label: t('order.line.more'), collapsible: true },
      ],
      itemFields: lineFields,
      newItem: newPurchaseLine,
      minItems: 1,
      maxItems: MAX_LINES,
      addText: t('order.line.add'),
      description: t('purchase.hints.lines'),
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

/** 表单中选择的受注（明細の「対応する受注明細」の選択肢に使う） */
function WatchSalesOrder({
  control,
  onChange,
}: {
  control: Control<PurchaseFormInput, unknown, PurchaseFormValues>
  onChange: (id: string) => void
}) {
  const id = useWatch({ control, name: 'salesOrderId' }) ?? ''
  useEffect(() => onChange(id), [id, onChange])
  return null
}

/** 発注的新建 / 编辑表单（独立页面中使用） */
export function PurchaseForm({
  defaultValues,
  onSubmit,
  onCancel,
}: {
  defaultValues: PurchaseFormInput
  onSubmit: (values: PurchaseFormValues) => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [salesOrderId, setSalesOrderId] = useState(defaultValues.salesOrderId ?? '')
  const { data: salesOrder } = orderHooks.useDetail(salesOrderId || undefined)
  const fields = useFormFields(salesOrderId ? salesOrder : undefined)
  return (
    <Card className="max-w-6xl pb-0">
      <CardContent>
        <SchemaForm
          aiFill={{ context: t('purchase.title') }}
          schema={purchaseFormSchema}
          columns={2}
          className="space-y-6"
          fields={fields}
          defaultValues={defaultValues}
          onSubmit={onSubmit}
          confirmLeave
          footer={(form) => (
            <div className="sticky bottom-0 z-10 -mx-6 grid grid-cols-2 gap-2 rounded-b-xl border-t bg-card px-6 py-3 sm:flex sm:justify-end">
              <WatchSalesOrder control={form.control} onChange={setSalesOrderId} />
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
