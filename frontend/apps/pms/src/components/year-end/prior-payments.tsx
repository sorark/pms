import { PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { currencyOptions, useMoneySettings } from '@sorark/raku/core'
import { Amount, DataTable, ModalForm, type DataTableColumnDef } from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { CardFrame, RowActions } from '@/components/employee/employee-salary'
import { usePriorPaymentWrites, usePriorPayments } from '@/services/prior-payments'
import { priorPaymentFormSchema, type PriorPayment } from '@/types/prior-payment'

type Field = 'payDate' | 'taxable' | 'socialInsurance' | 'incomeTax' | 'note'

/**
 * 導入前の給与支払実績：システムを年の途中から使うとき、それ以前にその年に支払った給与を支給日ごとに入力する（人事。参照 payroll:view・編集 payroll:edit）。
 * 年末調整（12 月支給の精算）と源泉徴収票の合計に含める
 */
export function PriorPayments({ employeeId, year }: { employeeId: string; year: number }) {
  const { t, i18n } = useTranslation()
  const money = useMoneySettings()
  const { data, isFetching } = usePriorPayments(employeeId, year)
  const { create, update, remove } = usePriorPaymentWrites(employeeId)
  const [editing, setEditing] = useState<PriorPayment | 'new' | null>(null)
  const current = editing && editing !== 'new' ? editing : undefined
  const f = (key: Field) => t(`priorPayment.fields.${key}`)
  const currencyOf = (v: { currency?: string | null }) => v.currency ?? money.defaultCurrency
  const rows = data?.list ?? []

  const amount = (
    key: 'taxable' | 'socialInsurance' | 'incomeTax',
  ): DataTableColumnDef<PriorPayment> => ({
    id: key,
    header: f(key),
    meta: { align: 'right' },
    cell: ({ row }) => <Amount value={row.original[key]} currency={row.original.currency} />,
  })
  const columns: DataTableColumnDef<PriorPayment>[] = [
    { accessorKey: 'payDate', header: f('payDate'), meta: { mobile: 'title' } },
    amount('taxable'),
    amount('socialInsurance'),
    amount('incomeTax'),
    { accessorKey: 'note', header: f('note'), cell: ({ row }) => row.original.note ?? '' },
    {
      id: 'actions',
      header: t('common.actions'),
      meta: { width: 100, mobile: 'actions', permission: 'payroll:edit' },
      cell: ({ row }) => (
        <RowActions
          onEdit={() => setEditing(row.original)}
          confirmTitle={t('priorPayment.deleteConfirm', { date: row.original.payDate })}
          onDelete={() => remove.mutateAsync(row.original)}
        />
      ),
    },
  ]

  return (
    <CardFrame
      testId="prior-payments"
      title={t('priorPayment.title')}
      description={t('priorPayment.description')}
      action={
        <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
          <PlusIcon />
          {t('priorPayment.create')}
        </Button>
      }
    >
      {rows.length === 0 && !isFetching ? (
        <p className="text-sm text-muted-foreground">{t('priorPayment.empty')}</p>
      ) : (
        <div className="space-y-2">
          <DataTable
            columns={columns}
            data={rows}
            loading={isFetching}
            paginate={false}
            columnToggle={false}
          />
          {data && (
            <p className="text-right text-sm tabular-nums" data-testid="prior-payments-total">
              {t('priorPayment.total')}：{f('taxable')}{' '}
              <Amount value={data.taxable} currency={data.currency} />・{f('socialInsurance')}{' '}
              <Amount value={data.socialInsurance} currency={data.currency} />・{f('incomeTax')}{' '}
              <Amount value={data.incomeTax} currency={data.currency} />
            </p>
          )}
        </div>
      )}
      <ModalForm
        title={current ? t('priorPayment.edit') : t('priorPayment.create')}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        schema={priorPaymentFormSchema}
        fields={[
          { name: 'payDate', label: f('payDate'), type: 'date' },
          {
            name: 'currency',
            label: t('order.fields.currency'),
            type: 'select',
            options: currencyOptions(money.currencies, i18n.language),
            hidden: () => !money.multiple,
          },
          {
            name: 'taxable',
            label: f('taxable'),
            type: 'amount',
            currency: currencyOf,
            description: t('priorPayment.hints.taxable'),
          },
          {
            name: 'socialInsurance',
            label: f('socialInsurance'),
            type: 'amount',
            currency: currencyOf,
            description: t('priorPayment.hints.socialInsurance'),
          },
          { name: 'incomeTax', label: f('incomeTax'), type: 'amount', currency: currencyOf },
          { name: 'note', label: f('note') },
        ]}
        defaultValues={
          current
            ? {
                payDate: current.payDate,
                taxable: current.taxable,
                socialInsurance: current.socialInsurance,
                incomeTax: current.incomeTax,
                currency: current.currency,
                note: current.note ?? '',
                version: current.version,
              }
            : {
                payDate: `${year}-01-25`,
                taxable: '',
                socialInsurance: '',
                incomeTax: '',
                note: '',
              }
        }
        onSubmit={(values) =>
          current
            ? update.mutateAsync({ id: current.id, data: values })
            : create.mutateAsync(values)
        }
      />
    </CardFrame>
  )
}
