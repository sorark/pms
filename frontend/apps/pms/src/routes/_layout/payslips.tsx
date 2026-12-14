import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Amount, DataTable, PageContainer, type DataTableColumnDef } from '@sorark/raku/pro'
import { MyPayslipDialog } from '@/components/payroll/payslip-dialog'
import { useMyPayslips } from '@/services/payroll'
import type { MyPayslipRow } from '@/types/payroll'

export const Route = createFileRoute('/_layout/payslips')({
  component: MyPayslipsPage,
})

/** 本人の給与明細（確定したものだけ。ログインしていれば誰でも） */
function MyPayslipsPage() {
  const { t } = useTranslation()
  const { data = [], isFetching } = useMyPayslips()
  const [payslipId, setPayslipId] = useState<string>()
  const f = (k: 'month' | 'payDate' | 'gross' | 'deductions' | 'net') => t(`payroll.fields.${k}`)
  const amount = (k: 'gross' | 'deductions' | 'net'): DataTableColumnDef<MyPayslipRow> => ({
    id: k,
    header: f(k),
    meta: { align: 'right' },
    cell: ({ row }) => <Amount value={row.original[k]} currency={row.original.currency} />,
  })
  const columns: DataTableColumnDef<MyPayslipRow>[] = [
    {
      id: 'month',
      header: f('month'),
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <button
          type="button"
          className="font-medium text-primary hover:underline"
          onClick={() => setPayslipId(row.original.id)}
        >
          {row.original.month}
        </button>
      ),
    },
    { accessorKey: 'payDate', header: f('payDate') },
    amount('gross'),
    amount('deductions'),
    amount('net'),
  ]
  return (
    <PageContainer title={t('payroll.my.title')} description={t('payroll.my.description')}>
      <DataTable
        columns={columns}
        data={data}
        loading={isFetching}
        paginate={false}
        columnToggle={false}
        emptyText={t('payroll.my.empty')}
      />
      <MyPayslipDialog payslipId={payslipId} onClose={() => setPayslipId(undefined)} />
    </PageContainer>
  )
}
