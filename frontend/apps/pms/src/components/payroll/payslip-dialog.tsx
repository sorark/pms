import { FileTextIcon, PencilIcon, RotateCcwIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Access, Amount, ConfirmButton, Descriptions, ModalForm } from '@sorark/raku/pro'
import { Badge } from '@sorark/raku/ui/badge'
import { Button } from '@sorark/raku/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@sorark/raku/ui/dialog'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { usePayrollLabels } from '@/components/payroll/use-payroll-labels'
import { openPayslipPdf, useMyPayslip, usePayrollWrites, usePayslip } from '@/services/payroll'
import { hoursText } from '@/types/salary'
import { payslipFormSchema, type Payslip, type PayslipLineItem } from '@/types/payroll'
import { LIST_AMOUNT_WIDTH } from '@/components/form-widths'

function LineTable({
  title,
  lines,
  total,
  currency,
  testId,
}: {
  title: string
  lines: PayslipLineItem[]
  total: string
  currency: string
  testId: string
}) {
  const { t } = useTranslation()
  const { lineName } = usePayrollLabels()
  return (
    <div className="rounded-md border" data-testid={testId}>
      <div className="border-b bg-muted/50 px-3 py-2 text-sm font-medium">{title}</div>
      <table className="w-full text-sm">
        <tbody>
          {lines.map((l, i) => (
            <tr key={i} className="border-b last:border-0">
              <td className="px-3 py-1.5">
                {lineName(l)}
                {l.kind === 'earning' && !l.taxable && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    {t('payroll.nonTaxable')}
                  </span>
                )}
              </td>
              <td className="px-3 py-1.5 text-right tabular-nums">
                <Amount value={l.amount} currency={currency} />
              </td>
            </tr>
          ))}
          <tr className="bg-muted/30 font-medium">
            <td className="px-3 py-1.5">{t('payroll.fields.total')}</td>
            <td className="px-3 py-1.5 text-right tabular-nums">
              <Amount value={total} currency={currency} />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

function PayslipBody({ slip }: { slip: Payslip }) {
  const { t } = useTranslation()
  const { warningText } = usePayrollLabels()
  const f = (
    k: 'workHours' | 'overtimeHours' | 'holidayHours' | 'absenceDays' | 'hourlyUnit' | 'taxable',
  ) => t(`payroll.fields.${k}`)
  return (
    <div className="space-y-4">
      {slip.warnings.length > 0 && (
        <ul className="space-y-1 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          {slip.warnings.map((w) => (
            <li key={w}>{warningText(w)}</li>
          ))}
        </ul>
      )}
      <Descriptions
        columns={3}
        items={[
          { label: f('workHours'), value: `${hoursText(slip.workHours)}h` },
          { label: f('overtimeHours'), value: `${hoursText(slip.overtimeHours)}h` },
          { label: f('holidayHours'), value: `${hoursText(slip.holidayHours)}h` },
          {
            label: f('absenceDays'),
            value: t('payroll.absenceText', {
              days: Number(slip.absenceDays),
              scheduled: slip.scheduledDays,
            }),
          },
          {
            label: f('hourlyUnit'),
            value: <Amount value={slip.hourlyUnit} currency={slip.currency} />,
          },
          { label: f('taxable'), value: <Amount value={slip.taxable} currency={slip.currency} /> },
        ]}
      />
      <div className="grid gap-4 md:grid-cols-2">
        <LineTable
          title={t('payroll.earnings')}
          lines={slip.lines.filter((l) => l.kind === 'earning')}
          total={slip.gross}
          currency={slip.currency}
          testId="payslip-earnings"
        />
        <LineTable
          title={t('payroll.deductionLines')}
          lines={slip.lines.filter((l) => l.kind === 'deduction')}
          total={slip.deductions}
          currency={slip.currency}
          testId="payslip-deductions"
        />
      </div>
      <div
        className="flex items-center justify-between rounded-md bg-primary/5 px-4 py-3"
        data-testid="payslip-net"
      >
        <span className="font-medium">{t('payroll.fields.net')}</span>
        <Amount value={slip.net} currency={slip.currency} className="text-lg font-semibold" />
      </div>
    </div>
  )
}

/** 給与明細の表示・修正（下書きの間、payroll:edit） */
export function PayslipDialog({
  runId,
  payslipId,
  onClose,
}: {
  runId: string
  payslipId: string | undefined
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { lineName } = usePayrollLabels()
  const { data: slip, isPending } = usePayslip(runId, payslipId)
  const { adjustPayslip, recalculatePayslip } = usePayrollWrites()
  const [editing, setEditing] = useState(false)
  const draft = slip?.runStatus === 'draft'

  return (
    <Dialog open={!!payslipId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {slip ? t('payroll.payslipTitle', { month: slip.month, name: slip.name }) : ''}
            {slip?.adjusted && <Badge variant="secondary">{t('payroll.adjusted')}</Badge>}
          </DialogTitle>
          <DialogDescription>{slip ? `${slip.code} · ${slip.name}` : ''}</DialogDescription>
        </DialogHeader>
        {isPending || !slip ? (
          <Skeleton className="h-64" />
        ) : (
          <>
            <PayslipBody slip={slip} />
            <div className="flex flex-wrap justify-end gap-2">
              <PdfButton slip={slip} mine={false} />
              {draft && (
                <Access permission="payroll:edit">
                  {slip.adjusted && (
                    <ConfirmButton
                      variant="outline"
                      title={t('payroll.recalculatePayslipConfirm')}
                      onConfirm={() =>
                        recalculatePayslip.mutateAsync({
                          runId,
                          id: slip.id,
                          version: slip.version,
                        })
                      }
                    >
                      <RotateCcwIcon />
                      {t('payroll.recalculatePayslip')}
                    </ConfirmButton>
                  )}
                  <Button onClick={() => setEditing(true)}>
                    <PencilIcon />
                    {t('payroll.adjust')}
                  </Button>
                </Access>
              )}
            </div>
            <ModalForm
              title={t('payroll.adjustTitle', { name: slip.name })}
              description={t('payroll.adjustHint')}
              open={editing}
              onOpenChange={setEditing}
              schema={payslipFormSchema(slip.currency)}
              widthClassName="sm:max-w-3xl"
              fields={[
                {
                  name: 'lines',
                  label: t('payroll.lines.title'),
                  type: 'list',
                  newItem: () => ({
                    kind: 'deduction',
                    code: 'OTHER',
                    name: '',
                    amount: '0',
                    taxable: false,
                  }),
                  itemFields: [
                    {
                      name: 'kind',
                      label: t('payroll.fields.kind'),
                      type: 'select',
                      width: '7rem',
                      options: [
                        { value: 'earning', label: t('payroll.kinds.earning') },
                        { value: 'deduction', label: t('payroll.kinds.deduction') },
                      ],
                    },
                    { name: 'name', label: t('payroll.fields.lineName') },
                    {
                      name: 'amount',
                      label: t('payroll.fields.amount'),
                      width: LIST_AMOUNT_WIDTH,
                    },
                    {
                      name: 'taxable',
                      label: t('payroll.fields.lineTaxable'),
                      type: 'checkbox',
                      width: '5rem',
                      disabled: (row) => row.kind === 'deduction',
                      disabledValue: false,
                    },
                  ],
                },
              ]}
              defaultValues={{
                lines: slip.lines.map((l) => ({ ...l, name: lineName(l) })),
                version: slip.version,
              }}
              onSubmit={(values) =>
                adjustPayslip
                  .mutateAsync({ runId, id: slip.id, data: values })
                  .then(() => undefined)
              }
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function PdfButton({ slip, mine }: { slip: Payslip; mine: boolean }) {
  const { t } = useTranslation()
  return (
    <Button variant="outline" onClick={() => void openPayslipPdf(slip, mine)}>
      <FileTextIcon />
      {t('payroll.pdf')}
    </Button>
  )
}

/** 本人の給与明細（確定したもの。表示と PDF だけ） */
export function MyPayslipDialog({
  payslipId,
  onClose,
}: {
  payslipId: string | undefined
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { data: slip, isPending } = useMyPayslip(payslipId)
  return (
    <Dialog open={!!payslipId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {slip ? t('payroll.payslipTitle', { month: slip.month, name: slip.name }) : ''}
          </DialogTitle>
          <DialogDescription>
            {slip ? `${t('payroll.fields.payDate')}：${slip.payDate}` : ''}
          </DialogDescription>
        </DialogHeader>
        {isPending || !slip ? (
          <Skeleton className="h-64" />
        ) : (
          <>
            <PayslipBody slip={slip} />
            <div className="flex justify-end">
              <PdfButton slip={slip} mine />
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
