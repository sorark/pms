import { PlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { FieldValues } from 'react-hook-form'
import { currencyOptions, useMoneySettings } from '@sorark/raku/core'
import { useLocale } from '@sorark/raku/i18n'
import { SchemaForm, type FieldConfig, type ListItemField } from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@sorark/raku/ui/dropdown-menu'
import { useOrderLabels } from '@/components/order/use-order-labels'
import { useContacts } from '@/services/partners'
import {
  invoiceFormSchema,
  MAX_INVOICE_LINES,
  type InvoiceFormInput,
  type InvoiceFormValues,
  type InvoiceLineInput,
} from '@/types/invoice'
import type { Order } from '@/types/order'
import { fromOrderLine, monthOptions, newLine, orderLineLabel } from './form-values'
import { useInvoiceLabels } from './use-invoice-labels'

const row = (r: FieldValues) => r as InvoiceLineInput

function useFormFields(partnerId: string, order: Order | undefined, defaults: InvoiceFormInput) {
  const { t } = useTranslation()
  const { lang } = useLocale()
  const money = useMoneySettings()
  const { f, lf, taxOptions } = useInvoiceLabels()
  const { unitOptions } = useOrderLabels()
  const { data: contacts = [] } = useContacts(partnerId)
  const currency = (v: FieldValues) => (v.currency as string) || money.defaultCurrency
  const orderLines = order?.lines ?? []
  const reduced = defaults.lines.some((l) => l.taxCategory === 'reduced')
  const rangeIds = new Set(orderLines.filter((l) => l.settlement === 'range').map((l) => l.id))
  // 精算（稼働時間）は上下割の受注明細に紐づく行だけ
  const notRange = (r: FieldValues) => !rangeIds.has(row(r).orderLineId ?? '')

  const lineFields: ListItemField[] = [
    { name: 'item', label: lf.item, span: 2 },
    { name: 'unit', label: lf.unit, type: 'select', options: unitOptions, width: '6rem' },
    {
      name: 'unitPrice',
      label: lf.unitPrice,
      type: 'amount',
      currency: (_r, values) => currency(values),
      width: '9rem',
    },
    { name: 'quantity', label: lf.quantity, placeholder: '1', width: '5.5rem' },
    {
      name: 'workHours',
      label: lf.workHours,
      placeholder: '160',
      description: t('invoice.hints.workHours'),
      width: '8rem',
      group: 'settlement',
      hidden: notRange,
    },
    // IT サービスはほぼ 10%。軽減税率（8%）は既に使っている請求書の編集時だけ選べる
    {
      name: 'taxCategory',
      label: lf.taxCategory,
      type: 'select',
      options: reduced ? taxOptions : taxOptions.filter((o) => o.value !== 'reduced'),
      width: '8rem',
      group: 'more',
    },
    {
      name: 'orderLineId',
      label: lf.orderLine,
      type: 'select',
      emptyLabel: '-',
      options: orderLines.map((l) => ({ value: l.id, label: orderLineLabel(l) })),
      width: '16rem',
      group: 'more',
      hidden: () => !order,
    },
    { name: 'note', label: lf.note, span: 2, group: 'more' },
  ]

  const basic = t('invoice.sections.basic')
  const lines = t('invoice.sections.lines')
  const other = t('invoice.sections.other')
  const fields: FieldConfig<InvoiceFormInput>[] = [
    { section: basic, name: 'title', label: f.title },
    {
      section: basic,
      name: 'contactId',
      label: f.contact,
      type: 'select',
      emptyLabel: '-',
      options: contacts.map((c) => ({
        value: c.id,
        label: c.department ? `${c.name}（${c.department}）` : c.name,
      })),
    },
    {
      section: basic,
      name: 'billingMonth',
      label: f.billingMonth,
      type: 'select',
      options: monthOptions(defaults.billingMonth),
    },
    { section: basic, name: 'invoiceDate', label: f.invoiceDate, type: 'date' },
    {
      section: basic,
      name: 'dueDate',
      label: f.dueDate,
      type: 'date',
      description: t('invoice.hints.dueDate'),
    },
    // 只启用一种币种时不显示；受注から作った請求書は受注の通貨に固定
    {
      section: basic,
      name: 'currency',
      label: f.currency,
      type: 'select',
      options: currencyOptions(money.currencies, lang),
      disabled: !!order,
      hidden: () => !money.multiple,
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
      description: t('invoice.hints.lines'),
    },
    { section: other, name: 'note', label: f.note, type: 'textarea', span: 2 },
  ]
  return fields
}

/** 請求書（下書き）の新建 / 编辑表单。顧客・受注は変更できない */
export function InvoiceForm({
  defaultValues,
  order,
  onSubmit,
  onCancel,
}: {
  defaultValues: InvoiceFormInput
  /** 受注から作った請求書の受注（明細の紐づけ・精算に使う） */
  order?: Order
  onSubmit: (values: InvoiceFormValues) => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const fields = useFormFields(defaultValues.partnerId, order, defaultValues)
  return (
    <Card className="max-w-6xl pb-0">
      <CardContent>
        <SchemaForm
          aiFill={{ context: t('invoice.title') }}
          schema={invoiceFormSchema}
          columns={2}
          className="space-y-6"
          fields={fields}
          defaultValues={defaultValues}
          onSubmit={onSubmit}
          confirmLeave
          footer={(form) => (
            <div className="sticky bottom-0 z-10 -mx-6 flex flex-wrap items-center gap-2 rounded-b-xl border-t bg-card px-6 py-3">
              {order && order.lines.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline">
                      <PlusIcon />
                      {t('invoice.line.addFromOrder')}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {order.lines.map((l) => (
                      <DropdownMenuItem
                        key={l.id}
                        onSelect={() => {
                          const current = form.getValues('lines')
                          // 空の手入力行だけのときは置き換える
                          const blank = current.length === 1 && !current[0].item
                          form.setValue(
                            'lines',
                            [...(blank ? [] : current), fromOrderLine(l)].slice(
                              0,
                              MAX_INVOICE_LINES,
                            ),
                            { shouldDirty: true },
                          )
                        }}
                      >
                        {orderLineLabel(l)}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <div className="ml-auto flex gap-2">
                <Button type="button" variant="outline" onClick={onCancel}>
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
