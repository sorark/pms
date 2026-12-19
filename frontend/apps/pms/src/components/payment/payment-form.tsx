import { useEffect, useState } from 'react'
import { useWatch, type UseFormReturn } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { currencyOptions, useMoneySettings } from '@sorark/raku/core'
import { useLocale } from '@sorark/raku/i18n'
import {
  Amount,
  DataTable,
  SchemaForm,
  SectionTitle,
  StatusTag,
  type DataTableColumnDef,
  type FieldConfig,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { customerRemoteOptions } from '@/services/partners'
import { useOpenInvoices } from '@/services/payments'
import { invoiceLabel } from './form-values'
import {
  MAX_ALLOCATIONS,
  PAYMENT_METHODS,
  paymentFormSchema,
  type OpenInvoice,
  type PaymentFormInput,
  type PaymentFormValues,
} from '@/types/payment'
import { LIST_AMOUNT_WIDTH } from '@/components/form-widths'

type Form = UseFormReturn<PaymentFormInput, unknown, PaymentFormValues>

const EMPTY: OpenInvoice[] = []

function useFormFields(open: OpenInvoice[]): FieldConfig<PaymentFormInput>[] {
  const { t } = useTranslation()
  const { lang } = useLocale()
  const money = useMoneySettings()
  const currency = (v: { currency?: string | null }) => v.currency || money.defaultCurrency
  const basic = t('payment.sections.basic')
  const allocations = t('payment.sections.allocations')
  return [
    {
      section: basic,
      name: 'partnerId',
      label: t('payment.fields.partner'),
      type: 'combobox',
      remote: customerRemoteOptions,
    },
    { section: basic, name: 'paymentDate', label: t('payment.fields.paymentDate'), type: 'date' },
    {
      section: basic,
      name: 'amount',
      label: t('payment.fields.amount'),
      type: 'amount',
      currency,
    },
    {
      section: basic,
      name: 'method',
      label: t('payment.fields.method'),
      type: 'select',
      options: PAYMENT_METHODS.map((m) => ({ value: m, label: t(`payment.methods.${m}`) })),
    },
    {
      section: basic,
      name: 'currency',
      label: t('payment.fields.currency'),
      type: 'select',
      options: currencyOptions(money.currencies, lang),
      hidden: () => !money.multiple,
    },
    { section: basic, name: 'note', label: t('payment.fields.note') },
    {
      section: allocations,
      name: 'allocations',
      label: t('payment.fields.allocations'),
      type: 'list',
      itemFields: [
        {
          name: 'invoiceId',
          label: t('payment.allocation.invoice'),
          type: 'select',
          options: open.map((i) => ({ value: i.id, label: invoiceLabel(i) })),
          span: 2,
        },
        {
          name: 'amount',
          label: t('payment.allocation.amount'),
          type: 'amount',
          currency: (_r, values) => currency(values),
          width: LIST_AMOUNT_WIDTH,
        },
        {
          name: 'fee',
          label: t('payment.allocation.fee'),
          type: 'amount',
          currency: (_r, values) => currency(values),
          width: LIST_AMOUNT_WIDTH,
        },
      ],
      newItem: () => ({ invoiceId: '', amount: '', fee: '' }),
      maxItems: MAX_ALLOCATIONS,
      description: t('payment.hints.allocations'),
    },
  ]
}

/** 顧客の未回収の請求書。「消込」で残高の全額を消込に追加する */
function OpenInvoices({
  form,
  paymentId,
  onLoaded,
}: {
  form: Form
  paymentId?: string
  onLoaded: (list: OpenInvoice[]) => void
}) {
  const { t } = useTranslation()
  const partnerId = useWatch({ control: form.control, name: 'partnerId' })
  const allocations = useWatch({ control: form.control, name: 'allocations' }) ?? []
  const { data = EMPTY, isFetching } = useOpenInvoices(partnerId || undefined, paymentId)
  useEffect(() => onLoaded(data), [data, onLoaded])
  const added = new Set(allocations.map((a) => a.invoiceId))

  const columns: DataTableColumnDef<OpenInvoice>[] = [
    {
      accessorKey: 'number',
      header: t('invoice.fields.number'),
      meta: { title: t('invoice.fields.number'), mobile: 'title' },
      cell: ({ row }) => (
        <span>
          {row.original.number}
          <span className="block text-xs text-muted-foreground">{row.original.title}</span>
        </span>
      ),
    },
    {
      accessorKey: 'billingMonth',
      header: t('payment.open.billingMonth'),
      meta: { title: t('payment.open.billingMonth') },
    },
    {
      accessorKey: 'dueDate',
      header: t('payment.open.dueDate'),
      meta: { title: t('payment.open.dueDate') },
      cell: ({ row }) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          {row.original.dueDate}
          {row.original.overdue && <StatusTag color="error">{t('invoice.overdue')}</StatusTag>}
        </span>
      ),
    },
    {
      accessorKey: 'total',
      header: t('payment.open.total'),
      meta: { title: t('payment.open.total'), align: 'right' },
      cell: ({ row }) => <Amount value={row.original.total} currency={row.original.currency} />,
    },
    {
      accessorKey: 'balance',
      header: t('payment.open.balance'),
      meta: { title: t('payment.open.balance'), align: 'right' },
      cell: ({ row }) => (
        <Amount
          value={row.original.balance}
          currency={row.original.currency}
          className="font-medium"
        />
      ),
    },
    {
      id: 'actions',
      header: '',
      meta: { width: 90, mobile: 'actions' },
      cell: ({ row }) => {
        const i = row.original
        const done = added.has(i.id)
        return (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={done || allocations.length >= MAX_ALLOCATIONS}
            aria-label={`${t('payment.open.allocate')} ${i.number}`}
            onClick={() => {
              // 空の行は置き換える
              const rows = form.getValues('allocations').filter((a) => a.invoiceId)
              form.setValue(
                'allocations',
                [...rows, { invoiceId: i.id, amount: i.balance, fee: '' }],
                { shouldDirty: true },
              )
            }}
          >
            {done ? t('payment.open.allocated') : t('payment.open.allocate')}
          </Button>
        )
      },
    },
  ]

  return (
    <section className="space-y-3" aria-label={t('payment.open.title')}>
      <div className="space-y-1">
        <SectionTitle as="h3" className="text-sm">
          {t('payment.open.title')}
        </SectionTitle>
        <p className="text-sm text-muted-foreground">{t('payment.open.description')}</p>
      </div>
      {partnerId ? (
        <DataTable
          columns={columns}
          data={data}
          loading={isFetching}
          emptyText={t('payment.open.empty')}
        />
      ) : (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          {t('payment.open.choosePartner')}
        </p>
      )}
    </section>
  )
}

/** 入金の新建 / 编辑表单（独立页面）。消込は未回収の請求書から追加する */
export function PaymentForm({
  defaultValues,
  paymentId,
  onSubmit,
  onCancel,
}: {
  defaultValues: PaymentFormInput
  /** 編集中の入金（その消込を残高に戻して表示する） */
  paymentId?: string
  onSubmit: (values: PaymentFormValues) => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<OpenInvoice[]>(EMPTY)
  const fields = useFormFields(open)
  return (
    <Card className="max-w-5xl pb-0">
      <CardContent>
        <SchemaForm
          aiFill={{ context: t('payment.title') }}
          schema={paymentFormSchema}
          columns={2}
          className="space-y-6"
          fields={fields}
          defaultValues={defaultValues}
          onSubmit={onSubmit}
          confirmLeave
          footer={(form) => (
            <>
              <OpenInvoices form={form} paymentId={paymentId} onLoaded={setOpen} />
              <div className="sticky bottom-0 z-10 -mx-6 grid grid-cols-2 gap-2 rounded-b-xl border-t bg-card px-6 py-3 sm:flex sm:justify-end">
                <Button type="button" variant="outline" onClick={onCancel}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" disabled={form.formState.isSubmitting}>
                  {t('common.save')}
                </Button>
              </div>
            </>
          )}
        />
      </CardContent>
    </Card>
  )
}
