import { createFileRoute } from '@tanstack/react-router'
import { PencilIcon, PlusIcon, Trash2Icon, UploadIcon } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDateTime, requirePermission } from '@sorark/raku/core'
import {
  Access,
  ConfirmButton,
  DataTable,
  ModalForm,
  PageContainer,
  SectionTitle,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Badge } from '@sorark/raku/ui/badge'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { usePayrollRates, usePayrollWrites, useTaxTables } from '@/services/payroll'
import { payrollRateFormSchema, type PayrollRate, type TaxTable } from '@/types/payroll'

export const Route = createFileRoute('/_layout/payroll-settings')({
  beforeLoad: requirePermission('payroll:view'),
  component: PayrollSettingsPage,
})

/** 9.850 → 9.85、160.00 → 160 */
const num = (v: string) => String(Number(v))

function Section({
  title,
  description,
  action,
  children,
  testId,
}: {
  title: string
  description: string
  action?: ReactNode
  children: ReactNode
  testId: string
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
        {action && <Access permission="payroll:edit">{action}</Access>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

type RateField =
  | 'period'
  | 'startMonth'
  | 'healthRate'
  | 'careRate'
  | 'pensionRate'
  | 'childRate'
  | 'employmentRate'
  | 'monthlyHours'
  | 'overtimePremium'
  | 'holidayPremium'
  | 'note'

function Rates() {
  const { t } = useTranslation()
  const { data: rates = [], isFetching } = usePayrollRates()
  const { createRate, updateRate, removeRate } = usePayrollWrites()
  const [editing, setEditing] = useState<PayrollRate | 'new' | null>(null)
  const current = editing && editing !== 'new' ? editing : undefined
  const base = current ?? (editing === 'new' ? rates[0] : undefined)
  const f = (k: RateField) => t(`payroll.rate.${k}`)
  const percent = (k: 'healthRate' | 'careRate' | 'pensionRate' | 'childRate' | 'employmentRate') =>
    ({
      id: k,
      header: f(k),
      meta: { align: 'right' },
      cell: ({ row }) => `${num(row.original[k])}%`,
    }) satisfies DataTableColumnDef<PayrollRate>

  const columns: DataTableColumnDef<PayrollRate>[] = [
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
    percent('healthRate'),
    percent('careRate'),
    percent('pensionRate'),
    percent('childRate'),
    percent('employmentRate'),
    {
      id: 'monthlyHours',
      header: f('monthlyHours'),
      meta: { align: 'right' },
      cell: ({ row }) => `${num(row.original.monthlyHours)}h`,
    },
    {
      id: 'premium',
      header: t('payroll.rate.premium'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) =>
        `${num(row.original.overtimePremium)} / ${num(row.original.holidayPremium)}`,
    },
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
      meta: { width: 100, mobile: 'actions', permission: 'payroll:edit' },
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
            title={t('payroll.rate.deleteConfirm', { month: row.original.startMonth })}
            onConfirm={() => removeRate.mutateAsync(row.original)}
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

  return (
    <Section
      testId="payroll-rates"
      title={t('payroll.rate.title')}
      description={t('payroll.rate.description')}
      action={
        <Button variant="outline" size="sm" onClick={() => setEditing('new')}>
          <PlusIcon />
          {t('payroll.rate.create')}
        </Button>
      }
    >
      <DataTable
        columns={columns}
        data={rates}
        loading={isFetching}
        paginate={false}
        columnToggle={false}
      />
      <ModalForm
        title={current ? t('payroll.rate.edit') : t('payroll.rate.create')}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        schema={payrollRateFormSchema}
        columns={2}
        widthClassName="sm:max-w-2xl"
        fields={[
          {
            name: 'startMonth',
            label: f('startMonth'),
            type: 'select',
            options: months.map((m) => ({ value: m, label: m })),
          },
          { name: 'monthlyHours', label: f('monthlyHours') },
          {
            name: 'healthRate',
            label: f('healthRate'),
            description: t('payroll.rate.hints.total'),
          },
          { name: 'careRate', label: f('careRate'), description: t('payroll.rate.hints.total') },
          {
            name: 'pensionRate',
            label: f('pensionRate'),
            description: t('payroll.rate.hints.total'),
          },
          { name: 'childRate', label: f('childRate'), description: t('payroll.rate.hints.total') },
          {
            name: 'employmentRate',
            label: f('employmentRate'),
            description: t('payroll.rate.hints.employment'),
          },
          { name: 'overtimePremium', label: f('overtimePremium') },
          { name: 'holidayPremium', label: f('holidayPremium') },
          { name: 'note', label: f('note'), span: 2 },
        ]}
        defaultValues={
          base
            ? {
                startMonth: current ? base.startMonth : now,
                healthRate: num(base.healthRate),
                careRate: num(base.careRate),
                pensionRate: num(base.pensionRate),
                childRate: num(base.childRate),
                employmentRate: num(base.employmentRate),
                monthlyHours: num(base.monthlyHours),
                overtimePremium: num(base.overtimePremium),
                holidayPremium: num(base.holidayPremium),
                note: current ? (base.note ?? '') : '',
                version: current?.version,
              }
            : {
                startMonth: now,
                healthRate: '',
                careRate: '',
                pensionRate: '',
                childRate: '0',
                employmentRate: '',
                monthlyHours: '160',
                overtimePremium: '1.25',
                holidayPremium: '1.35',
                note: '',
              }
        }
        onSubmit={(values) =>
          current
            ? updateRate.mutateAsync({ id: current.id, data: values })
            : createRate.mutateAsync(values)
        }
      />
    </Section>
  )
}

function TaxTables() {
  const { t } = useTranslation()
  const { data: tables = [], isFetching } = useTaxTables()
  const { importTaxTable } = usePayrollWrites()
  const fileRef = useRef<HTMLInputElement>(null)
  const thisYear = Number(currentMonth().slice(0, 4))
  const [year, setYear] = useState(thisYear)
  const columns: DataTableColumnDef<TaxTable>[] = [
    {
      id: 'year',
      header: t('payroll.taxTable.year'),
      meta: { mobile: 'title' },
      cell: ({ row }) => t('payroll.taxTable.yearText', { year: row.original.year }),
    },
    { accessorKey: 'rowCount', header: t('payroll.taxTable.rowCount'), meta: { align: 'right' } },
    {
      id: 'note',
      header: t('payroll.taxTable.note'),
      cell: ({ row }) =>
        row.original.note ? <span className="text-warning">{row.original.note}</span> : '',
    },
    {
      id: 'importedAt',
      header: t('payroll.taxTable.importedAt'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) => formatDateTime(row.original.importedAt),
    },
  ]
  return (
    <Section
      testId="payroll-tax-tables"
      title={t('payroll.taxTable.title')}
      description={t('payroll.taxTable.description')}
      action={
        <div className="flex items-center gap-2">
          <select
            aria-label={t('payroll.taxTable.year')}
            className="h-8 rounded-md border bg-background px-2 text-sm"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
          >
            {[thisYear + 1, thisYear, thisYear - 1].map((y) => (
              <option key={y} value={y}>
                {t('payroll.taxTable.yearText', { year: y })}
              </option>
            ))}
          </select>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            data-testid="tax-table-file"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) importTaxTable.mutate({ year, file })
            }}
          />
          <Button
            variant="outline"
            size="sm"
            disabled={importTaxTable.isPending}
            onClick={() => fileRef.current?.click()}
          >
            <UploadIcon />
            {t('payroll.taxTable.import')}
          </Button>
        </div>
      }
    >
      <DataTable
        columns={columns}
        data={tables}
        rowKey="year"
        loading={isFetching}
        paginate={false}
        columnToggle={false}
      />
      <p className="mt-3 text-xs text-muted-foreground">{t('payroll.taxTable.format')}</p>
    </Section>
  )
}

/** 給与計算の料率・基準と源泉徴収税額表 */
function PayrollSettingsPage() {
  const { t } = useTranslation()
  return (
    <PageContainer
      title={t('payroll.settingsTitle')}
      description={t('payroll.settingsDescription')}
    >
      <Rates />
      <TaxTables />
    </PageContainer>
  )
}
