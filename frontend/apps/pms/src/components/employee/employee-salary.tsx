import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { currencyOptions, useMoneySettings } from '@sorark/raku/core'
import {
  Access,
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
import {
  useResidentTaxes,
  useResidentTaxWrites,
  useSalaries,
  useSalaryWrites,
} from '@/services/salaries'
import type { Employee } from '@/types/employee'
import {
  hoursText,
  residentTaxFormSchema,
  salaryFormSchema,
  TAX_COLUMNS,
  type ResidentTax,
  type Salary,
} from '@/types/salary'
import { LIST_AMOUNT_WIDTH } from '@/components/form-widths'

/** 適用開始月の選択肢：2 年前〜1 年後（新しい順） */
function startMonthOptions(selected?: string) {
  const now = currentMonth()
  const months = Array.from({ length: 37 }, (_, i) => shiftMonth(now, 12 - i))
  if (selected && !months.includes(selected)) months.push(selected)
  return months.map((m) => ({ value: m, label: m }))
}

type SalaryField =
  | 'period'
  | 'startMonth'
  | 'baseSalary'
  | 'allowances'
  | 'allowanceName'
  | 'amount'
  | 'taxable'
  | 'overtimeBase'
  | 'allowanceTotal'
  | 'fixedOvertime'
  | 'includedHours'
  | 'fixedOvertimePay'
  | 'managerial'
  | 'monthlyTotal'
  | 'healthStandard'
  | 'pensionStandard'
  | 'socialInsurance'
  | 'employmentInsurance'
  | 'tax'
  | 'taxColumn'
  | 'dependents'
  | 'note'

/** 行の編集・削除ボタン（payroll:edit） */
export function RowActions({
  onEdit,
  confirmTitle,
  onDelete,
}: {
  onEdit: () => void
  confirmTitle: string
  onDelete: () => Promise<unknown>
}) {
  const { t } = useTranslation()
  return (
    <div className="flex gap-1">
      <Button variant="ghost" size="icon-sm" aria-label={t('common.edit')} onClick={onEdit}>
        <PencilIcon />
      </Button>
      <ConfirmButton
        variant="ghost"
        size="icon-sm"
        aria-label={t('common.delete')}
        danger
        title={confirmTitle}
        onConfirm={onDelete}
      >
        <Trash2Icon className="text-destructive" />
      </ConfirmButton>
    </div>
  )
}

export function CardFrame({
  testId,
  title,
  description,
  action,
  children,
}: {
  testId: string
  title: string
  description: string
  action: ReactNode
  children: ReactNode
}) {
  return (
    <Card className="gap-4" data-testid={testId}>
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {title}
          </SectionTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <Access permission="payroll:edit">{action}</Access>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

/**
 * 社員の給与設定（給与マスタ）の履歴。参照 payroll:view・編集 payroll:edit、正社員・契約社員だけ（呼び出し側で判定）
 */
export function EmployeeSalaries({ employee }: { employee: Employee }) {
  const { t, i18n } = useTranslation()
  const money = useMoneySettings()
  const { data: salaries = [], isFetching } = useSalaries(employee.id)
  const { create, update, remove } = useSalaryWrites(employee.id)
  /** null = 关闭；'new' = 新建（最新の設定を引き継ぐ） */
  const [editing, setEditing] = useState<Salary | 'new' | null>(null)
  const current = editing && editing !== 'new' ? editing : undefined
  const base = current ?? (editing === 'new' ? salaries[0] : undefined)
  const f = (key: SalaryField) => t(`salary.fields.${key}`)
  const taxText = (s: Salary) =>
    t('salary.taxText', { column: t(`salary.taxColumns.${s.taxColumn}`), count: s.dependents })

  const columns: DataTableColumnDef<Salary>[] = [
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
    {
      id: 'baseSalary',
      header: f('baseSalary'),
      meta: { align: 'right' },
      cell: ({ row }) => (
        <Amount value={row.original.baseSalary} currency={row.original.currency} />
      ),
    },
    {
      id: 'allowanceTotal',
      header: f('allowanceTotal'),
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span title={row.original.allowances.map((a) => a.name).join('・')}>
          <Amount value={row.original.allowanceTotal} currency={row.original.currency} />
        </span>
      ),
    },
    {
      id: 'fixedOvertime',
      header: f('fixedOvertime'),
      meta: { align: 'right' },
      cell: ({ row }) =>
        row.original.managerial ? (
          <span className="text-xs">{t('salary.managerialText')}</span>
        ) : row.original.fixedOvertimePay != null && row.original.includedHours != null ? (
          <span className="tabular-nums">
            <Amount value={row.original.fixedOvertimePay} currency={row.original.currency} />
            <span className="ml-1 text-xs text-muted-foreground">
              {t('salary.includedHoursText', { hours: hoursText(row.original.includedHours) })}
            </span>
          </span>
        ) : (
          '-'
        ),
    },
    {
      id: 'monthlyTotal',
      header: f('monthlyTotal'),
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span className="font-medium">
          <Amount value={row.original.monthlyTotal} currency={row.original.currency} />
        </span>
      ),
    },
    {
      id: 'healthStandard',
      header: f('healthStandard'),
      meta: { align: 'right', mobile: 'hidden' },
      cell: ({ row }) =>
        row.original.healthStandard != null ? (
          <Amount value={row.original.healthStandard} currency={row.original.currency} />
        ) : (
          t('salary.notInsured')
        ),
    },
    {
      id: 'tax',
      header: f('tax'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) => taxText(row.original),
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
      meta: { width: 100, mobile: 'actions', permission: 'payroll:edit' },
      cell: ({ row }) => (
        <RowActions
          onEdit={() => setEditing(row.original)}
          confirmTitle={t('salary.deleteConfirm', { month: row.original.startMonth })}
          onDelete={() => remove.mutateAsync(row.original)}
        />
      ),
    },
  ]

  const currencyOf = (v: { currency?: string | null }) => v.currency ?? money.defaultCurrency

  return (
    <CardFrame
      testId="employee-salaries"
      title={t('salary.title')}
      description={t('salary.description')}
      action={
        <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
          <PlusIcon />
          {t('salary.create')}
        </Button>
      }
    >
      {salaries.length === 0 && !isFetching ? (
        <p className="text-sm text-muted-foreground">{t('salary.empty')}</p>
      ) : (
        <DataTable
          columns={columns}
          data={salaries}
          loading={isFetching}
          paginate={false}
          columnToggle={false}
        />
      )}
      <ModalForm
        title={current ? t('salary.edit') : t('salary.create')}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        schema={salaryFormSchema}
        widthClassName="sm:max-w-3xl"
        columns={2}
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
            name: 'baseSalary',
            label: f('baseSalary'),
            type: 'amount',
            currency: currencyOf,
          },
          {
            name: 'allowances',
            label: f('allowances'),
            type: 'list',
            span: 2,
            description: t('salary.hints.allowances'),
            newItem: () => ({ name: '', amount: '', taxable: true, overtimeBase: true }),
            itemFields: [
              { name: 'name', label: f('allowanceName') },
              {
                name: 'amount',
                label: f('amount'),
                type: 'amount',
                width: LIST_AMOUNT_WIDTH,
                currency: (_row, values) => currencyOf(values),
              },
              { name: 'taxable', label: f('taxable'), type: 'checkbox', width: '6rem' },
              { name: 'overtimeBase', label: f('overtimeBase'), type: 'checkbox', width: '8rem' },
            ],
          },
          {
            name: 'managerial',
            label: f('managerial'),
            section: f('fixedOvertime'),
            type: 'switch',
            span: 2,
            description: t('salary.hints.managerial'),
          },
          {
            name: 'includedHours',
            label: f('includedHours'),
            section: f('fixedOvertime'),
            description: t('salary.hints.includedHours'),
          },
          {
            name: 'fixedOvertimePay',
            label: f('fixedOvertimePay'),
            section: f('fixedOvertime'),
            type: 'amount',
            currency: currencyOf,
          },
          {
            name: 'socialInsurance',
            label: f('socialInsurance'),
            section: t('salary.sections.insurance'),
            type: 'switch',
          },
          {
            name: 'employmentInsurance',
            label: f('employmentInsurance'),
            section: t('salary.sections.insurance'),
            type: 'switch',
          },
          {
            name: 'healthStandard',
            label: f('healthStandard'),
            section: t('salary.sections.insurance'),
            type: 'amount',
            currency: currencyOf,
            hidden: (v) => !v.socialInsurance,
          },
          {
            name: 'pensionStandard',
            label: f('pensionStandard'),
            section: t('salary.sections.insurance'),
            type: 'amount',
            currency: currencyOf,
            hidden: (v) => !v.socialInsurance,
          },
          {
            name: 'taxColumn',
            label: f('taxColumn'),
            section: t('salary.sections.tax'),
            type: 'radio',
            options: TAX_COLUMNS.map((c) => ({ value: c, label: t(`salary.taxColumns.${c}`) })),
          },
          {
            name: 'dependents',
            label: f('dependents'),
            section: t('salary.sections.tax'),
            type: 'number',
          },
          { name: 'note', label: f('note'), span: 2 },
        ]}
        defaultValues={
          base
            ? {
                startMonth: current ? base.startMonth : currentMonth(),
                baseSalary: base.baseSalary,
                currency: base.currency,
                allowances: base.allowances.map((a) => ({ ...a })),
                includedHours: base.includedHours != null ? hoursText(base.includedHours) : '',
                fixedOvertimePay: base.fixedOvertimePay ?? '',
                managerial: base.managerial,
                socialInsurance: base.socialInsurance,
                healthStandard: base.healthStandard ?? '',
                pensionStandard: base.pensionStandard ?? '',
                employmentInsurance: base.employmentInsurance,
                taxColumn: base.taxColumn,
                dependents: base.dependents,
                note: current ? (base.note ?? '') : '',
                version: current?.version,
              }
            : {
                startMonth: currentMonth(),
                baseSalary: '',
                allowances: [],
                includedHours: '',
                fixedOvertimePay: '',
                managerial: false,
                socialInsurance: true,
                healthStandard: '',
                pensionStandard: '',
                employmentInsurance: true,
                taxColumn: 'ko',
                dependents: 0,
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

/** 住民税の年度の選択肢：前年度〜翌年度 */
function fiscalYearOptions(selected?: number) {
  const [y, m] = currentMonth().split('-').map(Number)
  const now = m >= 6 ? y : y - 1
  const years = [now + 1, now, now - 1]
  if (selected && !years.includes(selected)) years.push(selected)
  return years.map((v) => ({ value: String(v), label: String(v) }))
}

/** 住民税（特別徴収税額通知書）。年度 = 6 月〜翌年 5 月 */
export function EmployeeResidentTaxes({ employee }: { employee: Employee }) {
  const { t, i18n } = useTranslation()
  const money = useMoneySettings()
  const { data: taxes = [], isFetching } = useResidentTaxes(employee.id)
  const { create, update, remove } = useResidentTaxWrites(employee.id)
  const [editing, setEditing] = useState<ResidentTax | 'new' | null>(null)
  const current = editing && editing !== 'new' ? editing : undefined
  const f = (key: 'fiscalYear' | 'juneAmount' | 'monthlyAmount' | 'annualAmount' | 'note') =>
    t(`residentTax.fields.${key}`)
  const currencyOf = (v: { currency?: string | null }) => v.currency ?? money.defaultCurrency

  const amountColumn = (
    key: 'juneAmount' | 'monthlyAmount' | 'annualAmount',
  ): DataTableColumnDef<ResidentTax> => ({
    id: key,
    header: f(key),
    meta: { align: 'right' },
    cell: ({ row }) => <Amount value={row.original[key]} currency={row.original.currency} />,
  })
  const columns: DataTableColumnDef<ResidentTax>[] = [
    {
      id: 'fiscalYear',
      header: f('fiscalYear'),
      meta: { mobile: 'title' },
      cell: ({ row }) => t('residentTax.yearText', { year: row.original.fiscalYear }),
    },
    amountColumn('juneAmount'),
    amountColumn('monthlyAmount'),
    amountColumn('annualAmount'),
    { accessorKey: 'note', header: f('note'), cell: ({ row }) => row.original.note ?? '' },
    {
      id: 'actions',
      header: t('common.actions'),
      meta: { width: 100, mobile: 'actions', permission: 'payroll:edit' },
      cell: ({ row }) => (
        <RowActions
          onEdit={() => setEditing(row.original)}
          confirmTitle={t('residentTax.deleteConfirm', { year: row.original.fiscalYear })}
          onDelete={() => remove.mutateAsync(row.original)}
        />
      ),
    },
  ]

  return (
    <CardFrame
      testId="employee-resident-taxes"
      title={t('residentTax.title')}
      description={t('residentTax.description')}
      action={
        <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
          <PlusIcon />
          {t('residentTax.create')}
        </Button>
      }
    >
      {taxes.length === 0 && !isFetching ? (
        <p className="text-sm text-muted-foreground">{t('residentTax.empty')}</p>
      ) : (
        <DataTable
          columns={columns}
          data={taxes}
          loading={isFetching}
          paginate={false}
          columnToggle={false}
        />
      )}
      <ModalForm
        title={current ? t('residentTax.edit') : t('residentTax.create')}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        schema={residentTaxFormSchema}
        fields={[
          {
            name: 'fiscalYear',
            label: f('fiscalYear'),
            type: 'select',
            options: fiscalYearOptions(current?.fiscalYear),
          },
          {
            name: 'currency',
            label: t('order.fields.currency'),
            type: 'select',
            options: currencyOptions(money.currencies, i18n.language),
            hidden: () => !money.multiple,
          },
          { name: 'juneAmount', label: f('juneAmount'), type: 'amount', currency: currencyOf },
          {
            name: 'monthlyAmount',
            label: f('monthlyAmount'),
            type: 'amount',
            currency: currencyOf,
          },
          { name: 'note', label: f('note') },
        ]}
        defaultValues={
          current
            ? {
                fiscalYear: String(current.fiscalYear),
                juneAmount: current.juneAmount,
                monthlyAmount: current.monthlyAmount,
                currency: current.currency,
                note: current.note ?? '',
                version: current.version,
              }
            : {
                fiscalYear: fiscalYearOptions()[1].value,
                juneAmount: '',
                monthlyAmount: '',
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
