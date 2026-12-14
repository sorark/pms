import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ApiError, http, type PageResult } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { Job } from '@sorark/raku/system'
import { openPdf } from '@/services/pdf'
import type {
  MyPayslipRow,
  Payslip,
  PayslipFormValues,
  PayrollRate,
  PayrollRateFormValues,
  PayrollRun,
  PayrollRunDetail,
  PayrollRunFormValues,
  TaxTable,
} from '@/types/payroll'

/** 参照 payroll:view、編集 payroll:edit */
export const payrollApi = {
  rates: () => http.get<PayrollRate[]>('/payroll/rates'),
  createRate: (data: PayrollRateFormValues) => http.post<PayrollRate>('/payroll/rates', data),
  updateRate: (id: string, data: PayrollRateFormValues) =>
    http.put<PayrollRate>(`/payroll/rates/${id}`, data),
  removeRate: (id: string, version: number) =>
    http.delete<void>(`/payroll/rates/${id}`, { searchParams: { version } }),

  taxTables: () => http.get<TaxTable[]>('/payroll/tax-tables'),
  /** 国税庁の月額表を CSV にしたもの（UTF-8 または Shift_JIS）でその年の税額表を置き換える */
  importTaxTable: (year: number, file: File, note?: string) => {
    const body = new FormData()
    body.append('file', file)
    if (note) body.append('note', note)
    return http.post<{ year: number; rowCount: number }>(`/payroll/tax-tables/${year}`, undefined, {
      body,
    })
  },

  runs: (query: { page?: number; pageSize?: number }) =>
    http.get<PageResult<PayrollRun>>('/payroll/runs', query),
  run: (id: string) => http.get<PayrollRunDetail>(`/payroll/runs/${id}`),
  createRun: (data: PayrollRunFormValues) => http.post<PayrollRunDetail>('/payroll/runs', data),
  updateRun: (id: string, data: { payDate: string; note?: string | null; version: number }) =>
    http.put<PayrollRunDetail>(`/payroll/runs/${id}`, data),
  recalculate: (id: string, version: number) =>
    http.post<PayrollRunDetail>(`/payroll/runs/${id}/recalculate`, { version }),
  confirm: (id: string, version: number) =>
    http.post<PayrollRunDetail>(`/payroll/runs/${id}/confirm`, { version }),
  reopen: (id: string, version: number) =>
    http.post<PayrollRunDetail>(`/payroll/runs/${id}/reopen`, { version }),
  removeRun: (id: string, version: number) =>
    http.delete<void>(`/payroll/runs/${id}`, { searchParams: { version } }),

  payslip: (runId: string, id: string) =>
    http.get<Payslip>(`/payroll/runs/${runId}/payslips/${id}`),
  adjustPayslip: (runId: string, id: string, data: PayslipFormValues) =>
    http.put<Payslip>(`/payroll/runs/${runId}/payslips/${id}`, data),
  recalculatePayslip: (runId: string, id: string, version: number) =>
    http.post<Payslip>(`/payroll/runs/${runId}/payslips/${id}/recalculate`, { version }),
  /** 明細書 PDF（確定前は透かし入り） */
  payslipPdf: (runId: string, id: string) => http.blob(`/payroll/runs/${runId}/payslips/${id}/pdf`),
  /** CSV 出力（後台任务） */
  export: (id: string) => http.post<Job>(`/payroll/runs/${id}/export`),
  /** 給与振込の全銀データ（確定後、payroll:edit と employee:bank） */
  zengin: (id: string) => http.blob(`/payroll/runs/${id}/zengin`),
  // 本人（確定した自分の明細だけ）
  mine: () => http.get<MyPayslipRow[]>('/payroll/my'),
  myPayslip: (id: string) => http.get<Payslip>(`/payroll/my/${id}`),
  myPayslipPdf: (id: string) => http.blob(`/payroll/my/${id}/pdf`),
}

const pdfName = (slip: Pick<Payslip, 'month' | 'code'>) => `payslip-${slip.month}-${slip.code}.pdf`

/** 明細書 PDF を新しいタブで開く（mine：本人の明細） */
export const openPayslipPdf = (
  slip: Pick<Payslip, 'id' | 'runId' | 'month' | 'code'>,
  mine: boolean,
) =>
  openPdf(
    () => (mine ? payrollApi.myPayslipPdf(slip.id) : payrollApi.payslipPdf(slip.runId, slip.id)),
    pdfName(slip),
  )

/** 給与振込の全銀データをダウンロードする（ファイル名は支給日） */
export async function downloadPayrollZengin(run: Pick<PayrollRun, 'id' | 'payDate'>) {
  const blob = await payrollApi.zengin(run.id)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `zengin-salary-${run.payDate.replaceAll('-', '')}.txt`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const KEY = ['payroll'] as const

export const usePayrollRates = () =>
  useQuery({ queryKey: [...KEY, 'rates'], queryFn: payrollApi.rates })

export const useTaxTables = () =>
  useQuery({ queryKey: [...KEY, 'tax-tables'], queryFn: payrollApi.taxTables })

export const usePayrollRuns = (query: { page?: number; pageSize?: number }) =>
  useQuery({
    queryKey: [...KEY, 'runs', query],
    queryFn: () => payrollApi.runs(query),
    placeholderData: keepPreviousData,
  })

export const usePayrollRun = (id: string) =>
  useQuery({ queryKey: [...KEY, 'run', id], queryFn: () => payrollApi.run(id) })

export const usePayslip = (runId: string, id: string | undefined) =>
  useQuery({
    queryKey: [...KEY, 'payslip', runId, id],
    queryFn: () => payrollApi.payslip(runId, id!),
    enabled: !!id,
  })

export const useMyPayslips = () => useQuery({ queryKey: [...KEY, 'my'], queryFn: payrollApi.mine })

export const useMyPayslip = (id: string | undefined) =>
  useQuery({
    queryKey: [...KEY, 'my', id],
    queryFn: () => payrollApi.myPayslip(id!),
    enabled: !!id,
  })

/** 給与計算の更新系。成功したら一覧・詳細・明細を読み直す */
export function usePayrollWrites() {
  const queryClient = useQueryClient()
  const refresh = () => void queryClient.invalidateQueries({ queryKey: KEY })
  const ok =
    (
      message:
        | 'common.createSuccess'
        | 'common.saveSuccess'
        | 'common.deleteSuccess'
        | 'payroll.recalculated'
        | 'payroll.confirmed'
        | 'payroll.reopened'
        | 'payroll.taxTable.imported',
    ) =>
    () => {
      toast.success(tr(message))
      refresh()
    }
  return {
    createRate: useMutation({
      mutationFn: payrollApi.createRate,
      onSuccess: ok('common.createSuccess'),
    }),
    updateRate: useMutation({
      mutationFn: ({ id, data }: { id: string; data: PayrollRateFormValues }) =>
        payrollApi.updateRate(id, data),
      onSuccess: ok('common.saveSuccess'),
    }),
    removeRate: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        payrollApi.removeRate(id, version),
      onSuccess: ok('common.deleteSuccess'),
    }),
    importTaxTable: useMutation({
      mutationFn: ({ year, file, note }: { year: number; file: File; note?: string }) =>
        payrollApi.importTaxTable(year, file, note),
      onSuccess: ok('payroll.taxTable.imported'),
      // ファイルの誤りは項目（file）のエラーで返るが、フォームではないので通知で表示する
      onError: (e) => {
        if (e instanceof ApiError && e.fieldErrors)
          toast.error(e.fieldErrors.file ?? e.message, { id: e.message })
      },
    }),
    createRun: useMutation({
      mutationFn: payrollApi.createRun,
      onSuccess: ok('common.createSuccess'),
    }),
    updateRun: useMutation({
      mutationFn: ({
        id,
        ...data
      }: {
        id: string
        payDate: string
        note?: string | null
        version: number
      }) => payrollApi.updateRun(id, data),
      onSuccess: ok('common.saveSuccess'),
    }),
    recalculate: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        payrollApi.recalculate(id, version),
      onSuccess: ok('payroll.recalculated'),
    }),
    confirm: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        payrollApi.confirm(id, version),
      onSuccess: ok('payroll.confirmed'),
    }),
    reopen: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        payrollApi.reopen(id, version),
      onSuccess: ok('payroll.reopened'),
    }),
    removeRun: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        payrollApi.removeRun(id, version),
      onSuccess: ok('common.deleteSuccess'),
    }),
    adjustPayslip: useMutation({
      mutationFn: ({ runId, id, data }: { runId: string; id: string; data: PayslipFormValues }) =>
        payrollApi.adjustPayslip(runId, id, data),
      onSuccess: ok('common.saveSuccess'),
    }),
    recalculatePayslip: useMutation({
      mutationFn: ({ runId, id, version }: { runId: string; id: string; version: number }) =>
        payrollApi.recalculatePayslip(runId, id, version),
      onSuccess: ok('payroll.recalculated'),
    }),
  }
}
