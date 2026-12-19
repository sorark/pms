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
import { supplierRemoteOptions } from '@/services/partners'
import { useOpenBills } from '@/services/supplier-payments'
import { PAYMENT_METHODS } from '@/types/payment'
import {
  MAX_SUPPLIER_ALLOCATIONS,
  supplierPaymentFormSchema,
  type OpenBill,
  type SupplierPaymentFormInput,
  type SupplierPaymentFormValues,
} from '@/types/supplier-payment'
import { billLabel } from './form-values'
import { LIST_AMOUNT_WIDTH } from '@/components/form-widths'

type Form = UseFormReturn<SupplierPaymentFormInput, unknown, SupplierPaymentFormValues>

const EMPTY: OpenBill[] = []

function useFormFields(open: OpenBill[]): FieldConfig<SupplierPaymentFormInput>[] {
  const { t } = useTranslation()
  const { lang } = useLocale()
  const money = useMoneySettings()
  const currency = (v: { currency?: string | null }) => v.currency || money.defaultCurrency
  const basic = t('supplierPayment.sections.basic')
  const allocations = t('supplierPayment.sections.allocations')
  return [
    {
      section: basic,
      name: 'partnerId',
      label: t('supplierPayment.fields.partner'),
      type: 'combobox',
      remote: supplierRemoteOptions,
    },
    {
      section: basic,
      name: 'paymentDate',
      label: t('supplierPayment.fields.paymentDate'),
      type: 'date',
    },
    {
      section: basic,
      name: 'method',
      label: t('supplierPayment.fields.method'),
      type: 'select',
      options: PAYMENT_METHODS.map((m) => ({ value: m, label: t(`payment.methods.${m}`) })),
    },
    {
      section: basic,
      name: 'currency',
      label: t('supplierPayment.fields.currency'),
      type: 'select',
      options: currencyOptions(money.currencies, lang),
      hidden: () => !money.multiple,
    },
    { section: basic, name: 'note', label: t('supplierPayment.fields.note'), span: 2 },
    {
      section: allocations,
      name: 'allocations',
      label: t('supplierPayment.fields.allocations'),
      type: 'list',
      itemFields: [
        {
          name: 'billId',
          label: t('supplierPayment.allocation.bill'),
          type: 'select',
          options: open.map((b) => ({ value: b.id, label: billLabel(b) })),
          span: 2,
        },
        {
          name: 'amount',
          label: t('supplierPayment.allocation.amount'),
          type: 'amount',
          currency: (_r, values) => currency(values),
          width: LIST_AMOUNT_WIDTH,
        },
        {
          name: 'fee',
          label: t('supplierPayment.allocation.fee'),
          type: 'amount',
          currency: (_r, values) => currency(values),
          width: LIST_AMOUNT_WIDTH,
        },
      ],
      newItem: () => ({ billId: '', amount: '', fee: '' }),
      maxItems: MAX_SUPPLIER_ALLOCATIONS,
      description: t('supplierPayment.hints.allocations'),
    },
  ]
}

/** 仕入先の未払いの仕入。「消込」で残高の全額を消込に追加する */
function OpenBills({
  form,
  paymentId,
  onLoaded,
}: {
  form: Form
  paymentId?: string
  onLoaded: (list: OpenBill[]) => void
}) {
  const { t } = useTranslation()
  const partnerId = useWatch({ control: form.control, name: 'partnerId' })
  const allocations = useWatch({ control: form.control, name: 'allocations' }) ?? []
  const { data = EMPTY, isFetching } = useOpenBills(partnerId || undefined, paymentId)
  useEffect(() => onLoaded(data), [data, onLoaded])
  const added = new Set(allocations.map((a) => a.billId))

  const columns: DataTableColumnDef<OpenBill>[] = [
    {
      accessorKey: 'number',
      header: t('supplierBill.fields.number'),
      meta: { title: t('supplierBill.fields.number'), mobile: 'title' },
      cell: ({ row }) => (
        <span>
          {row.original.number}
          <span className="block text-xs text-muted-foreground">
            {row.original.purchaseOrder?.name}
          </span>
        </span>
      ),
    },
    {
      accessorKey: 'billingMonth',
      header: t('supplierBill.fields.billingMonth'),
      meta: { title: t('supplierBill.fields.billingMonth') },
    },
    {
      accessorKey: 'dueDate',
      header: t('supplierBill.fields.dueDate'),
      meta: { title: t('supplierBill.fields.dueDate') },
      cell: ({ row }) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          {row.original.dueDate}
          {row.original.overdue && (
            <StatusTag color="error">{t('supplierPayment.overdue')}</StatusTag>
          )}
        </span>
      ),
    },
    {
      accessorKey: 'total',
      header: t('supplierBill.fields.total'),
      meta: { title: t('supplierBill.fields.total'), align: 'right' },
      cell: ({ row }) => <Amount value={row.original.total} currency={row.original.currency} />,
    },
    {
      accessorKey: 'balance',
      header: t('supplierPayment.fields.balance'),
      meta: { title: t('supplierPayment.fields.balance'), align: 'right' },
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
        const b = row.original
        const done = added.has(b.id)
        return (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={done || allocations.length >= MAX_SUPPLIER_ALLOCATIONS}
            aria-label={`${t('payment.open.allocate')} ${b.number}`}
            onClick={() => {
              // 空の行は置き換える
              const rows = form.getValues('allocations').filter((a) => a.billId)
              form.setValue(
                'allocations',
                [...rows, { billId: b.id, amount: b.balance, fee: '' }],
                {
                  shouldDirty: true,
                },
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
    <section className="space-y-3" aria-label={t('supplierPayment.open.title')}>
      <div className="space-y-1">
        <SectionTitle as="h3" className="text-sm">
          {t('supplierPayment.open.title')}
        </SectionTitle>
        <p className="text-sm text-muted-foreground">{t('supplierPayment.open.description')}</p>
      </div>
      {partnerId ? (
        <DataTable
          columns={columns}
          data={data}
          loading={isFetching}
          emptyText={t('supplierPayment.open.empty')}
        />
      ) : (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          {t('supplierPayment.open.choosePartner')}
        </p>
      )}
    </section>
  )
}

/** 支払の新建 / 编辑表单（独立页面）。消込は未払いの仕入から追加する。支払額は消込額の合計 */
export function SupplierPaymentForm({
  defaultValues,
  paymentId,
  onSubmit,
  onCancel,
}: {
  defaultValues: SupplierPaymentFormInput
  /** 編集中の支払（その消込を残高に戻して表示する） */
  paymentId?: string
  onSubmit: (values: SupplierPaymentFormValues) => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<OpenBill[]>(EMPTY)
  const fields = useFormFields(open)
  return (
    <Card className="max-w-5xl pb-0">
      <CardContent>
        <SchemaForm
          schema={supplierPaymentFormSchema}
          columns={2}
          className="space-y-6"
          fields={fields}
          defaultValues={defaultValues}
          onSubmit={onSubmit}
          confirmLeave
          footer={(form) => (
            <>
              <OpenBills form={form} paymentId={paymentId} onLoaded={setOpen} />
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
