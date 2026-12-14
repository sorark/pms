import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  Access,
  Amount,
  DataTable,
  EnumTag,
  ModalForm,
  PageContainer,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { usePayrollLabels } from '@/components/payroll/use-payroll-labels'
import { usePayrollRuns, usePayrollWrites } from '@/services/payroll'
import { payrollRunFormSchema, type PayrollRun } from '@/types/payroll'

const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
})
type PayrollSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/payroll/')({
  validateSearch: (search: Record<string, unknown>): PayrollSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('payroll:view'),
  component: PayrollPage,
})

const EMPTY: PayrollRun[] = []

/** 給与計算の一覧（勤務月ごと）と新しい月の計算 */
function PayrollPage() {
  const { t } = useTranslation()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const { page = 1, pageSize = 12 } = search
  const { data, isFetching } = usePayrollRuns({ page, pageSize })
  const { createRun } = usePayrollWrites()
  const { statusMap } = usePayrollLabels()
  const [creating, setCreating] = useState(false)
  const f = (
    k: 'month' | 'payDate' | 'status' | 'headcount' | 'gross' | 'deductions' | 'net' | 'note',
  ) => t(`payroll.fields.${k}`)
  const amount = (key: 'gross' | 'deductions' | 'net'): DataTableColumnDef<PayrollRun> => ({
    id: key,
    header: f(key),
    meta: { align: 'right' },
    cell: ({ row }) =>
      row.original[key] != null && row.original.currency ? (
        <Amount value={row.original[key]} currency={row.original.currency} />
      ) : (
        '-'
      ),
  })
  const columns: DataTableColumnDef<PayrollRun>[] = [
    {
      id: 'month',
      header: f('month'),
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <Link
          to="/payroll/$id"
          params={{ id: row.original.id }}
          className="font-medium text-primary hover:underline"
        >
          {row.original.month}
        </Link>
      ),
    },
    { accessorKey: 'payDate', header: f('payDate') },
    {
      id: 'status',
      header: f('status'),
      cell: ({ row }) => <EnumTag value={row.original.status} map={statusMap} />,
    },
    {
      id: 'headcount',
      header: f('headcount'),
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span>
          {row.original.headcount}
          {row.original.warningCount > 0 && (
            <span className="ml-1 text-xs text-warning">
              {t('payroll.warningCount', { count: row.original.warningCount })}
            </span>
          )}
        </span>
      ),
    },
    amount('gross'),
    amount('deductions'),
    amount('net'),
    {
      id: 'updatedAt',
      header: t('common.lastUpdated'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) => (
        <UpdatedInfo at={row.original.updatedAt} by={row.original.updatedByName} />
      ),
    },
  ]
  const now = currentMonth()
  const months = Array.from({ length: 13 }, (_, i) => shiftMonth(now, 1 - i))

  return (
    <PageContainer
      title={t('payroll.title')}
      description={t('payroll.description')}
      extra={
        <Access permission="payroll:edit">
          <Button onClick={() => setCreating(true)}>
            <PlusIcon />
            {t('payroll.create')}
          </Button>
        </Access>
      }
    >
      <DataTable
        columns={columns}
        data={data?.list ?? EMPTY}
        loading={isFetching}
        total={data?.total ?? 0}
        pagination={{ page, pageSize }}
        onPaginationChange={(p) =>
          navigate({
            to: '/payroll',
            search: { page: p.page, pageSize: p.pageSize },
            replace: true,
          })
        }
      />
      <ModalForm
        title={t('payroll.create')}
        description={t('payroll.createHint')}
        open={creating}
        onOpenChange={setCreating}
        schema={payrollRunFormSchema}
        fields={[
          {
            name: 'month',
            label: f('month'),
            type: 'select',
            options: months.map((m) => ({ value: m, label: m })),
          },
          {
            name: 'payDate',
            label: f('payDate'),
            type: 'date',
            description: t('payroll.payDateHint'),
          },
          { name: 'note', label: f('note') },
        ]}
        defaultValues={{ month: shiftMonth(now, -1), payDate: '', note: '' }}
        onSubmit={async (values) => {
          const detail = await createRun.mutateAsync(values)
          await navigate({ to: '/payroll/$id', params: { id: detail.run.id } })
        }}
      />
    </PageContainer>
  )
}
