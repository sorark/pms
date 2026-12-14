import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import {
  CheckIcon,
  DownloadIcon,
  LandmarkIcon,
  PencilIcon,
  RefreshCwIcon,
  Trash2Icon,
  Undo2Icon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { requirePermission } from '@sorark/raku/core'
import {
  Access,
  Amount,
  ConfirmButton,
  DataTable,
  Descriptions,
  EnumTag,
  ModalForm,
  PageContainer,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Badge } from '@sorark/raku/ui/badge'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { useSubmitJob } from '@sorark/raku/system'
import { PayslipDialog } from '@/components/payroll/payslip-dialog'
import { usePayrollLabels } from '@/components/payroll/use-payroll-labels'
import { useDepts } from '@/services/organization'
import {
  downloadPayrollZengin,
  payrollApi,
  usePayrollRun,
  usePayrollWrites,
} from '@/services/payroll'
import { optionalText } from '@/types/employee'
import type { PayslipSummary } from '@/types/payroll'

export const Route = createFileRoute('/_layout/payroll/$id')({
  beforeLoad: requirePermission('payroll:view'),
  component: PayrollRunPage,
})

const runEditSchema = z.object({
  payDate: z.string().min(1),
  note: optionalText(500),
  version: z.number(),
})

/** 給与計算の詳細：社員ごとの明細、再計算・確定・差し戻し */
function PayrollRunPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const navigate = useNavigate()
  const { data, isPending } = usePayrollRun(id)
  const { data: depts = [] } = useDepts()
  const { recalculate, confirm, reopen, removeRun, updateRun } = usePayrollWrites()
  const { statusMap, warningText } = usePayrollLabels()
  const [payslipId, setPayslipId] = useState<string>()
  const [editing, setEditing] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const exportCsv = useSubmitJob(() => payrollApi.export(id))
  const f = (
    k:
      | 'month'
      | 'payDate'
      | 'status'
      | 'headcount'
      | 'gross'
      | 'deductions'
      | 'net'
      | 'note'
      | 'confirmedAt',
  ) => t(`payroll.fields.${k}`)

  if (!data) return isPending ? <Skeleton className="h-96" /> : null
  const { run, payslips, missing } = data
  const draft = run.status === 'draft'
  const deptName = (deptId?: string | null) => depts.find((d) => d.id === deptId)?.name ?? '-'
  const total = (v: string | null | undefined) =>
    v != null && run.currency ? <Amount value={v} currency={run.currency} /> : '-'

  const columns: DataTableColumnDef<PayslipSummary>[] = [
    { accessorKey: 'code', header: t('employee.fields.code') },
    {
      id: 'name',
      header: t('employee.fields.name'),
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <button
          type="button"
          className="font-medium text-primary hover:underline"
          onClick={() => setPayslipId(row.original.id)}
        >
          {row.original.name}
        </button>
      ),
    },
    {
      id: 'dept',
      header: t('employee.fields.dept'),
      meta: { mobile: 'hidden' },
      cell: ({ row }) => deptName(row.original.deptId),
    },
    ...(['gross', 'deductions', 'net'] as const).map((key): DataTableColumnDef<PayslipSummary> => ({
      id: key,
      header: f(key),
      meta: { align: 'right' },
      cell: ({ row }) => (
        <span className={key === 'net' ? 'font-medium' : undefined}>
          <Amount value={row.original[key]} currency={row.original.currency} />
        </span>
      ),
    })),
    {
      id: 'warnings',
      header: t('payroll.fields.warnings'),
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {row.original.adjusted && <Badge variant="secondary">{t('payroll.adjusted')}</Badge>}
          {row.original.warnings.map((w) => (
            <Badge key={w} variant="outline" className="border-warning/60 text-warning">
              {warningText(w)}
            </Badge>
          ))}
        </div>
      ),
    },
  ]

  return (
    <PageContainer
      title={t('payroll.detailTitle', { month: run.month })}
      back="/payroll"
      description={t('payroll.detailDescription')}
      extra={
        <>
          <Button
            variant="outline"
            disabled={exportCsv.isPending}
            onClick={() => exportCsv.mutate()}
          >
            <DownloadIcon />
            {t('payroll.export')}
          </Button>
          {!draft && (
            <Access permission={['payroll:edit', 'employee:bank']}>
              <Button
                variant="outline"
                title={t('payroll.zenginHint')}
                disabled={downloading}
                onClick={async () => {
                  setDownloading(true)
                  try {
                    await downloadPayrollZengin(run)
                    toast.success(t('payroll.zenginDone'))
                  } finally {
                    setDownloading(false)
                  }
                }}
              >
                <LandmarkIcon />
                {t('payroll.zengin')}
              </Button>
            </Access>
          )}
          <Access permission="payroll:edit">
            {draft ? (
              <>
                <ConfirmButton
                  variant="outline"
                  danger
                  title={t('payroll.deleteConfirm', { month: run.month })}
                  onConfirm={async () => {
                    await removeRun.mutateAsync({ id, version: run.version })
                    await navigate({ to: '/payroll' })
                  }}
                >
                  <Trash2Icon className="text-destructive" />
                  {t('common.delete')}
                </ConfirmButton>
                <Button variant="outline" onClick={() => setEditing(true)}>
                  <PencilIcon />
                  {t('common.edit')}
                </Button>
                <ConfirmButton
                  variant="outline"
                  title={t('payroll.recalculateConfirm')}
                  onConfirm={() => recalculate.mutateAsync({ id, version: run.version })}
                >
                  <RefreshCwIcon />
                  {t('payroll.recalculate')}
                </ConfirmButton>
                <ConfirmButton
                  title={t('payroll.confirmConfirm', { month: run.month })}
                  onConfirm={() => confirm.mutateAsync({ id, version: run.version })}
                >
                  <CheckIcon />
                  {t('payroll.confirm')}
                </ConfirmButton>
              </>
            ) : (
              <ConfirmButton
                variant="outline"
                title={t('payroll.reopenConfirm')}
                onConfirm={() => reopen.mutateAsync({ id, version: run.version })}
              >
                <Undo2Icon />
                {t('payroll.reopen')}
              </ConfirmButton>
            )}
          </Access>
        </>
      }
    >
      <Card>
        <CardContent data-testid="payroll-summary">
          <Descriptions
            columns={3}
            items={[
              { label: f('status'), value: <EnumTag value={run.status} map={statusMap} /> },
              { label: f('payDate'), value: run.payDate },
              { label: f('headcount'), value: run.headcount },
              { label: f('gross'), value: total(run.gross) },
              { label: f('deductions'), value: total(run.deductions) },
              {
                label: f('net'),
                value: <span className="text-lg font-semibold">{total(run.net)}</span>,
              },
              ...(run.confirmedAt
                ? [
                    {
                      label: f('confirmedAt'),
                      value: `${run.confirmedAt.slice(0, 10)} ${run.confirmedByName ?? ''}`,
                    },
                  ]
                : []),
              ...(run.note ? [{ label: f('note'), value: run.note, span: 3 as const }] : []),
            ]}
          />
        </CardContent>
      </Card>
      {missing.length > 0 && (
        <p className="text-sm text-warning" data-testid="payroll-missing">
          {t('payroll.missing', { count: missing.length })}
          {missing.map((m, i) => (
            <span key={m.employeeId}>
              {i > 0 && '、'}
              <Link
                to="/employees/$id"
                params={{ id: m.employeeId }}
                className="underline hover:text-primary"
              >
                {m.name}
              </Link>
            </span>
          ))}
        </p>
      )}
      <DataTable columns={columns} data={payslips} paginate={false} rowKey="id" />
      <PayslipDialog runId={id} payslipId={payslipId} onClose={() => setPayslipId(undefined)} />
      <ModalForm
        title={t('payroll.editTitle', { month: run.month })}
        description={t('payroll.editHint')}
        open={editing}
        onOpenChange={setEditing}
        schema={runEditSchema}
        fields={[
          { name: 'payDate', label: f('payDate'), type: 'date' },
          { name: 'note', label: f('note') },
        ]}
        defaultValues={{ payDate: run.payDate, note: run.note ?? '', version: run.version }}
        onSubmit={(values) => updateRun.mutateAsync({ id, ...values })}
      />
    </PageContainer>
  )
}
