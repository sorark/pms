import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { http, isOptimisticLockError, type PageResult } from '@sorark/raku/core'
import { useInvalidateApprovals, type ApprovalRequest } from '@sorark/raku/system'
import { openPdf } from '@/services/pdf'
import type {
  YearEnd,
  YearEndFormValues,
  YearEndQuery,
  YearEndReopenValues,
  YearEndRow,
} from '@/types/year-end'

export const yearEndApi = {
  /** 一覧（社員 × 年、payroll:view） */
  list: (query: YearEndQuery) => http.get<PageResult<YearEndRow>>('/year-end', query),
  /** 自分の申告（社員が紐付いていない・対象外のユーザーはエラー、画面で案内） */
  mine: (year: number) => http.get<YearEnd>('/year-end/mine', { year }, { showError: false }),
  ofEmployee: (employeeId: string, year: number) =>
    http.get<YearEnd>(`/year-end/employees/${employeeId}`, { year }),
  detail: (id: string) => http.get<YearEnd>(`/year-end/${id}`),
  save: (employeeId: string, year: number, data: YearEndFormValues) =>
    http.put<YearEnd>(`/year-end/employees/${employeeId}?year=${year}`, data),
  /** 提出（承認申請）。まだ保存していない年は version を null に */
  submit: (employeeId: string, year: number, version: number | null) =>
    http.post<ApprovalRequest>(`/year-end/employees/${employeeId}/approval?year=${year}`, {
      version,
    }),
  /** 差し戻し後の再提出（version は申請の版本号） */
  resubmit: (approvalId: string, version: number) =>
    http.put<ApprovalRequest>(`/year-end/approvals/${approvalId}`, { version }),
  /** 確定した申告を差し戻す（人事、理由は本人に通知） */
  reopen: (id: string, data: YearEndReopenValues) =>
    http.post<YearEnd>(`/year-end/${id}/reopen`, data),
}

/** 源泉徴収票（受給者交付用）を新しいタブで開く。本人は給与計算の確定後、人事は確定前も（透かし入り） */
export const openWithholdingSlip = (employeeId: string, year: number) =>
  openPdf(
    () => http.blob(`/year-end/employees/${employeeId}/withholding-slip?year=${year}`),
    `withholding-slip-${year}.pdf`,
  )

/** 源泉徴収票をまとめて（payroll:view、部署は下位を含む） */
export const openWithholdingSlips = (year: number, deptId?: string) =>
  openPdf(
    () =>
      http.blob(
        `/year-end/withholding-slips?${new URLSearchParams(deptId ? { year: String(year), deptId } : { year: String(year) })}`,
      ),
    `withholding-slips-${year}.pdf`,
  )

const KEY = ['year-end'] as const

export const useYearEndList = (query: YearEndQuery) =>
  useQuery({
    queryKey: [...KEY, 'list', query],
    queryFn: () => yearEndApi.list(query),
    placeholderData: keepPreviousData,
  })

/** 申告：employeeId を省略すると自分の分 */
export const useYearEnd = (year: number, employeeId?: string) =>
  useQuery({
    queryKey: [...KEY, employeeId ?? 'mine', year],
    queryFn: () => (employeeId ? yearEndApi.ofEmployee(employeeId, year) : yearEndApi.mine(year)),
    retry: false,
  })

export const useYearEndDetail = (id: string) =>
  useQuery({ queryKey: [...KEY, 'detail', id], queryFn: () => yearEndApi.detail(id) })

/** 保存・提出・再提出・差し戻し。成功後は申告と一覧、承認関連を読み直す */
export function useYearEndActions() {
  const qc = useQueryClient()
  const invalidateApprovals = useInvalidateApprovals()
  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: KEY }), invalidateApprovals()])
  const onError = (e: unknown) => {
    if (isOptimisticLockError(e)) void refresh()
  }
  return {
    save: useMutation({
      mutationFn: (v: { employeeId: string; year: number; data: YearEndFormValues }) =>
        yearEndApi.save(v.employeeId, v.year, v.data),
      onSuccess: refresh,
      onError,
    }),
    submit: useMutation({
      mutationFn: (y: YearEnd) => yearEndApi.submit(y.employeeId, y.year, y.id ? y.version : null),
      onSuccess: refresh,
      onError,
    }),
    resubmit: useMutation({
      mutationFn: (v: { approvalId: string; version: number }) =>
        yearEndApi.resubmit(v.approvalId, v.version),
      onSuccess: refresh,
      onError,
    }),
    reopen: useMutation({
      mutationFn: (v: { id: string; data: YearEndReopenValues }) => yearEndApi.reopen(v.id, v.data),
      onSuccess: refresh,
      onError,
    }),
  }
}
