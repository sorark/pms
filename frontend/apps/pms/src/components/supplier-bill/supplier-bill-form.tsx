import { useTranslation } from 'react-i18next'
import type { FieldValues } from 'react-hook-form'
import type { FileInfo } from '@sorark/raku/core'
import { FileUpload, SchemaForm, type FieldConfig, type ListItemField } from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { useInvoiceLabels } from '@/components/invoice/use-invoice-labels'
import { useOrderLabels } from '@/components/order/use-order-labels'
import { MAX_INVOICE_LINES } from '@/types/invoice'
import type { Purchase, PurchaseLine } from '@/types/purchase'
import {
  supplierBillFormSchema,
  type SupplierBillFormInput,
  type SupplierBillFormValues,
  type SupplierBillLineInput,
} from '@/types/supplier-bill'
import { useSupplierBillLabels } from './use-supplier-bill-labels'

const row = (r: FieldValues) => r as SupplierBillLineInput

/** 発注明細の表示名：品目（要員） */
const purchaseLineLabel = (l: PurchaseLine) =>
  l.employee ? `${l.item}（${l.employee.name}）` : l.item

/** 手動で追加する明細（交通費など）の初期値 */
const newLine = (): SupplierBillLineInput => ({
  purchaseLineId: '',
  item: '',
  unit: 'lot',
  unitPrice: '',
  quantity: '1',
  taxCategory: 'standard',
  workHours: '',
  note: '',
})

function useFormFields(purchase: Purchase | undefined, defaults: SupplierBillFormInput) {
  const { t } = useTranslation()
  const { lf, taxOptions } = useInvoiceLabels()
  const { unitOptions } = useOrderLabels()
  const { f, roundingOptions } = useSupplierBillLabels()
  const currency = defaults.currency
  const purchaseLines = purchase?.lines ?? []
  const reduced = defaults.lines.some((l) => l.taxCategory === 'reduced')
  const rangeIds = new Set(purchaseLines.filter((l) => l.settlement === 'range').map((l) => l.id))
  // 精算（稼働時間）は上下割の発注明細に紐づく行だけ
  const notRange = (r: FieldValues) => !rangeIds.has(row(r).purchaseLineId ?? '')

  const lineFields: ListItemField[] = [
    { name: 'item', label: lf.item, span: 2 },
    { name: 'unit', label: lf.unit, type: 'select', options: unitOptions, width: '6rem' },
    { name: 'unitPrice', label: lf.unitPrice, type: 'amount', currency, width: '9rem' },
    { name: 'quantity', label: lf.quantity, placeholder: '1', width: '5.5rem' },
    {
      name: 'workHours',
      label: lf.workHours,
      placeholder: '160',
      description: t('supplierBill.hints.workHours'),
      width: '8rem',
      group: 'settlement',
      hidden: notRange,
    },
    {
      name: 'taxCategory',
      label: lf.taxCategory,
      type: 'select',
      options: reduced ? taxOptions : taxOptions.filter((o) => o.value !== 'reduced'),
      width: '8rem',
      group: 'more',
    },
    {
      name: 'purchaseLineId',
      label: t('supplierBill.line.purchaseLine'),
      type: 'select',
      emptyLabel: '-',
      options: purchaseLines.map((l) => ({ value: l.id, label: purchaseLineLabel(l) })),
      width: '16rem',
      group: 'more',
    },
    { name: 'note', label: lf.note, span: 2, group: 'more' },
  ]

  const basic = t('supplierBill.sections.basic')
  const lines = t('supplierBill.sections.lines')
  const other = t('supplierBill.sections.other')
  const fields: FieldConfig<SupplierBillFormInput>[] = [
    { section: basic, name: 'billDate', label: f.billDate, type: 'date' },
    { section: basic, name: 'supplierInvoiceNo', label: f.supplierInvoiceNo },
    {
      section: basic,
      name: 'dueDate',
      label: f.dueDate,
      type: 'date',
      description: t('supplierBill.hints.dueDate'),
    },
    {
      section: basic,
      name: 'taxRounding',
      label: f.taxRounding,
      type: 'select',
      options: roundingOptions,
      description: t('supplierBill.hints.taxRounding'),
    },
    {
      section: lines,
      name: 'lines',
      label: f.lines,
      type: 'list',
      itemGroups: [
        { name: 'settlement', label: lf.settlement },
        { name: 'more', label: t('invoice.line.more'), collapsible: true },
      ],
      itemFields: lineFields,
      newItem: newLine,
      minItems: 1,
      maxItems: MAX_INVOICE_LINES,
      addText: t('invoice.line.add'),
      description: t('supplierBill.hints.lines'),
    },
    {
      section: other,
      name: 'files',
      label: f.files,
      description: t('supplierBill.hints.files'),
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
  return fields
}

/** 仕入（下書き）の编辑表单。発注・対象月は変更できない */
export function SupplierBillForm({
  defaultValues,
  purchase,
  onSubmit,
  onCancel,
}: {
  defaultValues: SupplierBillFormInput
  /** 仕入の発注（明細の紐づけ・精算に使う） */
  purchase?: Purchase
  onSubmit: (values: SupplierBillFormValues) => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const fields = useFormFields(purchase, defaultValues)
  return (
    <Card className="max-w-6xl pb-0">
      <CardContent>
        <SchemaForm
          schema={supplierBillFormSchema}
          columns={2}
          className="space-y-6"
          fields={fields}
          defaultValues={defaultValues}
          onSubmit={onSubmit}
          confirmLeave
          footer={(form) => (
            <div className="sticky bottom-0 z-10 -mx-6 flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t bg-card px-6 py-3">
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
